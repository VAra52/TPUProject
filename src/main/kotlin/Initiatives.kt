package app.Mainfabric

import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.auth.authenticate
import io.ktor.server.config.ApplicationConfig
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import org.jetbrains.exposed.v1.core.ResultRow
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.and
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.core.inList
import org.jetbrains.exposed.v1.core.or
import org.jetbrains.exposed.v1.jdbc.*
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import org.slf4j.Logger
import kotlin.time.Clock
import kotlin.time.Duration.Companion.days
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

@Serializable
data class CreateInitiativeRequest(val title: String, val description: String, val category: String = "other")

/** Категории, которые принимает API. */
private val ALLOWED_CATEGORIES = setOf(
    "dormitory", "sport", "science", "creativity", "digital", "academic", "profkom", "other"
)

/** Статусы модерации инициативы. */
private const val STATUS_PENDING = "pending"
private const val STATUS_APPROVED = "approved"
private const val STATUS_REJECTED = "rejected"
private val ALLOWED_STATUSES = setOf(STATUS_PENDING, STATUS_APPROVED, STATUS_REJECTED)

@Serializable
data class InitiativeDto(
    val id: String,
    val title: String,
    val description: String,
    val category: String,
    val status: String,
    val rejectionReason: String? = null,
    val publishedAt: String? = null,
    val voteCount: Int,
    val votedByMe: Boolean,
    val isMine: Boolean,
    val createdAt: String
)

@Serializable
data class InitiativeListResponse(val items: List<InitiativeDto>, val limit: Int, val offset: Long, val total: Long)

@Serializable data class VoteResponse(val voteCount: Int, val votedByMe: Boolean)

/** Инициатива в очереди модерации: автор виден администратору. */
@Serializable
data class ModerationItemDto(
    val id: String,
    val title: String,
    val description: String,
    val category: String,
    val status: String,
    val rejectionReason: String? = null,
    val authorEmail: String,
    val createdAt: String
)

@Serializable data class ModerationCounts(val pending: Long, val approved: Long, val rejected: Long)

@Serializable data class ModerationListResponse(val items: List<ModerationItemDto>, val counts: ModerationCounts)

@Serializable data class RejectRequest(val reason: String)

class InitiativeService(
    config: ApplicationConfig,
    private val mailer: Mailer,
    private val log: Logger
) {
    private val voteSecret = config.property("voting.secret").getString().toByteArray()

    /** Почты администраторов (модераторов) из конфигурации. */
    private val adminEmails = config.property("moderation.admins").getList()
        .map { it.trim().lowercase() }
        .toSet()

    /** Анонимный идентификатор голоса: без секрета по нему нельзя восстановить пользователя,
     *  а для разных инициатив у одного человека получаются несвязанные значения. */
    private fun voterHash(userId: UUID, initiativeId: UUID): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(voteSecret, "HmacSHA256"))
        return mac.doFinal("$userId:$initiativeId".toByteArray())
    }

    private fun toDto(row: ResultRow, userId: UUID, voted: Boolean) = InitiativeDto(
        id = row[Initiatives.id].value.toString(),
        title = row[Initiatives.title],
        description = row[Initiatives.description],
        category = row[Initiatives.category],
        status = row[Initiatives.status],
        rejectionReason = row[Initiatives.rejectionReason],
        publishedAt = row[Initiatives.publishedAt]?.toString(),
        voteCount = row[Initiatives.voteCount],
        votedByMe = voted,
        isMine = row[Initiatives.authorId].value == userId,
        createdAt = row[Initiatives.createdAt].toString()
    )

    private fun toModerationDto(row: ResultRow, authorEmail: String) = ModerationItemDto(
        id = row[Initiatives.id].value.toString(),
        title = row[Initiatives.title],
        description = row[Initiatives.description],
        category = row[Initiatives.category],
        status = row[Initiatives.status],
        rejectionReason = row[Initiatives.rejectionReason],
        authorEmail = authorEmail,
        createdAt = row[Initiatives.createdAt].toString()
    )

    private fun findRow(id: UUID): ResultRow =
        Initiatives.selectAll().where { Initiatives.id eq id }.firstOrNull()
            ?: throw ApiException(HttpStatusCode.NotFound, "not_found", "Инициатива не найдена")

    private fun hasVoted(userId: UUID, id: UUID): Boolean {
        val hash = voterHash(userId, id)
        return !Votes.selectAll().where { (Votes.initiativeId eq id) and (Votes.voterHash eq hash) }.empty()
    }

    /** Пересчитываем счётчик по таблице голосов, чтобы он не расходился с реальностью. */
    private fun recount(id: UUID): Int {
        val count = Votes.selectAll().where { Votes.initiativeId eq id }.count().toInt()
        Initiatives.update({ Initiatives.id eq id }) { it[voteCount] = count }
        return count
    }

    private fun userEmailTx(userId: UUID): String =
        Users.selectAll().where { Users.id eq userId }.firstOrNull()?.get(Users.email) ?: ""

    private fun isAdminTx(userId: UUID): Boolean = userEmailTx(userId) in adminEmails

    private fun requireAdmin(userId: UUID) {
        if (!isAdminTx(userId)) {
            throw ApiException(HttpStatusCode.Forbidden, "forbidden", "Недостаточно прав")
        }
    }

    private fun requirePublished(row: ResultRow) {
        if (row[Initiatives.status] != STATUS_APPROVED) {
            throw ApiException(
                HttpStatusCode.Conflict,
                "not_published",
                "Подписать можно только опубликованную инициативу"
            )
        }
        val publishedAt = row[Initiatives.publishedAt]
        if (publishedAt != null && publishedAt + 30.days <= Clock.System.now()) {
            throw ApiException(HttpStatusCode.Conflict, "voting_closed", "Сбор подписей завершён")
        }
    }

    private fun countByStatus(status: String): Long =
        Initiatives.selectAll().where { Initiatives.status eq status }.count()

    suspend fun me(userId: UUID): MeResponse = withContext(Dispatchers.IO) {
        transaction {
            val email = userEmailTx(userId)
            if (email.isEmpty()) {
                throw ApiException(HttpStatusCode.Unauthorized, "unauthorized", "Требуется вход")
            }
            MeResponse(userId.toString(), email, email in adminEmails)
        }
    }

    suspend fun list(userId: UUID, limit: Int, offset: Long): InitiativeListResponse =
        withContext(Dispatchers.IO) {
            transaction {
                // Видны все опубликованные инициативы + собственные (в любом статусе)
                val total = Initiatives.selectAll()
                    .where { (Initiatives.status eq STATUS_APPROVED) or (Initiatives.authorId eq userId) }
                    .count()

                val rows = Initiatives.selectAll()
                    .where { (Initiatives.status eq STATUS_APPROVED) or (Initiatives.authorId eq userId) }
                    .orderBy(Initiatives.voteCount to SortOrder.DESC, Initiatives.createdAt to SortOrder.DESC)
                    .limit(limit)
                    .offset(offset)
                    .toList()

                val ids = rows.map { it[Initiatives.id] }
                val hashes = rows.map { voterHash(userId, it[Initiatives.id].value) }
                val votedIds: Set<UUID> = if (rows.isEmpty()) emptySet() else
                    Votes.selectAll()
                        .where { (Votes.initiativeId inList ids) and (Votes.voterHash inList hashes) }
                        .map { it[Votes.initiativeId].value }
                        .toSet()

                InitiativeListResponse(
                    items = rows.map { toDto(it, userId, it[Initiatives.id].value in votedIds) },
                    limit = limit,
                    offset = offset,
                    total = total
                )
            }
        }

    suspend fun get(userId: UUID, id: UUID): InitiativeDto = withContext(Dispatchers.IO) {
        transaction {
            val row = findRow(id)
            val isAuthor = row[Initiatives.authorId].value == userId
            // Чужие неопубликованные инициативы не показываем вообще
            if (row[Initiatives.status] != STATUS_APPROVED && !isAuthor && !isAdminTx(userId)) {
                throw ApiException(HttpStatusCode.NotFound, "not_found", "Инициатива не найдена")
            }
            toDto(row, userId, hasVoted(userId, id))
        }
    }

    suspend fun create(userId: UUID, title: String, description: String, category: String): InitiativeDto {
        val t = title.trim()
        val d = description.trim()
        val c = category.trim().lowercase()
        if (t.length !in 3..120) {
            throw ApiException(HttpStatusCode.BadRequest, "validation_failed", "Название должно быть от 3 до 120 символов")
        }
        if (d.length !in 10..5000) {
            throw ApiException(HttpStatusCode.BadRequest, "validation_failed", "Описание должно быть от 10 до 5000 символов")
        }
        if (c !in ALLOWED_CATEGORIES) {
            throw ApiException(HttpStatusCode.BadRequest, "validation_failed", "Неизвестная категория")
        }
        return withContext(Dispatchers.IO) {
            transaction {
                val newId = Initiatives.insertAndGetId {
                    it[Initiatives.authorId] = userId
                    it[Initiatives.title] = t
                    it[Initiatives.description] = d
                    it[Initiatives.category] = c
                    // status не задаём: сработает DEFAULT 'pending'
                }.value
                toDto(findRow(newId), userId, false)
            }
        }
    }

    suspend fun delete(userId: UUID, id: UUID) = withContext(Dispatchers.IO) {
        transaction {
            val row = findRow(id)
            if (row[Initiatives.authorId].value != userId) {
                throw ApiException(HttpStatusCode.Forbidden, "forbidden", "Удалять можно только свои инициативы")
            }
            Initiatives.deleteWhere { Initiatives.id eq id }   // голоса удаляются каскадом
            Unit
        }
    }

    suspend fun vote(userId: UUID, id: UUID): VoteResponse = withContext(Dispatchers.IO) {
        transaction {
            val row = findRow(id)
            requirePublished(row)
            val hash = voterHash(userId, id)
            Votes.insertIgnore {      // повторный голос игнорируется
                it[Votes.initiativeId] = id
                it[Votes.voterHash] = hash
            }
            VoteResponse(recount(id), true)
        }
    }

    suspend fun unvote(userId: UUID, id: UUID): VoteResponse = withContext(Dispatchers.IO) {
        transaction {
            findRow(id)
            val hash = voterHash(userId, id)
            Votes.deleteWhere { (Votes.initiativeId eq id) and (Votes.voterHash eq hash) }
            VoteResponse(recount(id), false)
        }
    }

    // ===== Модерация =====

    suspend fun listForModeration(
        adminId: UUID,
        status: String?,
        limit: Int,
        offset: Long
    ): ModerationListResponse = withContext(Dispatchers.IO) {
        transaction {
            requireAdmin(adminId)

            val rows = if (status == null) {
                Initiatives.selectAll()
                    .orderBy(Initiatives.createdAt to SortOrder.DESC)
                    .limit(limit)
                    .offset(offset)
                    .toList()
            } else {
                Initiatives.selectAll()
                    .where { Initiatives.status eq status }
                    // Очередь модерации — от старых к новым, остальное — от новых к старым
                    .orderBy(Initiatives.createdAt to if (status == STATUS_PENDING) SortOrder.ASC else SortOrder.DESC)
                    .limit(limit)
                    .offset(offset)
                    .toList()
            }

            val authorIds = rows.map { it[Initiatives.authorId] }
            val emailById = if (authorIds.isEmpty()) emptyMap() else
                Users.selectAll().where { Users.id inList authorIds }
                    .associate { it[Users.id].value to it[Users.email] }

            ModerationListResponse(
                items = rows.map { toModerationDto(it, emailById[it[Initiatives.authorId].value] ?: "") },
                counts = ModerationCounts(
                    pending = countByStatus(STATUS_PENDING),
                    approved = countByStatus(STATUS_APPROVED),
                    rejected = countByStatus(STATUS_REJECTED)
                )
            )
        }
    }

    suspend fun approve(adminId: UUID, id: UUID): ModerationItemDto {
        val (dto, email, title) = withContext(Dispatchers.IO) {
            transaction {
                requireAdmin(adminId)
                findRow(id)
                Initiatives.update({ Initiatives.id eq id }) {
                    it[status] = STATUS_APPROVED
                    it[rejectionReason] = null
                    it[moderatedAt] = Clock.System.now()
                    // Сбор подписей начинается именно с публикации
                    it[publishedAt] = Clock.System.now()
                }
                val row = findRow(id)
                val authorEmail = userEmailTx(row[Initiatives.authorId].value)
                Triple(toModerationDto(row, authorEmail), authorEmail, row[Initiatives.title])
            }
        }
        notifyAuthor(email, title, approved = true, reason = null)
        return dto
    }

    suspend fun reject(adminId: UUID, id: UUID, rawReason: String): ModerationItemDto {
        val reason = rawReason.trim()
        if (reason.isEmpty() || reason.length > 500) {
            throw ApiException(
                HttpStatusCode.BadRequest,
                "validation_failed",
                "Укажите причину отклонения (до 500 символов)"
            )
        }
        val (dto, email, title) = withContext(Dispatchers.IO) {
            transaction {
                requireAdmin(adminId)
                findRow(id)
                Initiatives.update({ Initiatives.id eq id }) {
                    it[status] = STATUS_REJECTED
                    it[rejectionReason] = reason
                    it[moderatedAt] = Clock.System.now()
                }
                val row = findRow(id)
                val authorEmail = userEmailTx(row[Initiatives.authorId].value)
                Triple(toModerationDto(row, authorEmail), authorEmail, row[Initiatives.title])
            }
        }
        notifyAuthor(email, title, approved = false, reason = reason)
        return dto
    }

    private suspend fun notifyAuthor(email: String, title: String, approved: Boolean, reason: String?) {
        if (!mailer.enabled || email.isEmpty()) return
        try {
            mailer.sendModerationResult(email, title, approved, reason)
        } catch (e: Exception) {
            // Недоступная почта не должна отменять решение модератора
            log.error("Failed to send moderation email to {}", email, e)
        }
    }
}

private fun ApplicationCall.initiativeId(): UUID =
    parameters["id"]?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        ?: throw ApiException(HttpStatusCode.BadRequest, "invalid_id", "Некорректный id")

fun Route.initiativeRoutes(service: InitiativeService) {
    authenticate("auth-jwt") {
        route("/initiatives") {
            get {
                val limit = (call.request.queryParameters["limit"]?.toIntOrNull() ?: 20).coerceIn(1, 50)
                val offset = (call.request.queryParameters["offset"]?.toLongOrNull() ?: 0L).coerceAtLeast(0L)
                call.respond(service.list(call.userId(), limit, offset))
            }
            post {
                val body = call.receive<CreateInitiativeRequest>()
                call.respond(HttpStatusCode.Created, service.create(call.userId(), body.title, body.description, body.category))
            }
            route("/{id}") {
                get { call.respond(service.get(call.userId(), call.initiativeId())) }
                delete {
                    service.delete(call.userId(), call.initiativeId())
                    call.respond(HttpStatusCode.NoContent)
                }
                route("/vote") {
                    put { call.respond(service.vote(call.userId(), call.initiativeId())) }
                    delete { call.respond(service.unvote(call.userId(), call.initiativeId())) }
                }
            }
        }
    }
}

fun Route.moderationRoutes(service: InitiativeService) {
    authenticate("auth-jwt") {
        route("/admin/initiatives") {
            get {
                val status = call.request.queryParameters["status"]
                if (status != null && status !in ALLOWED_STATUSES) {
                    throw ApiException(HttpStatusCode.BadRequest, "invalid_status", "Неизвестный статус")
                }
                val limit = (call.request.queryParameters["limit"]?.toIntOrNull() ?: 100).coerceIn(1, 200)
                val offset = (call.request.queryParameters["offset"]?.toLongOrNull() ?: 0L).coerceAtLeast(0L)
                call.respond(service.listForModeration(call.userId(), status, limit, offset))
            }
            post("/{id}/approve") {
                call.respond(service.approve(call.userId(), call.initiativeId()))
            }
            post("/{id}/reject") {
                val body = call.receive<RejectRequest>()
                call.respond(service.reject(call.userId(), call.initiativeId(), body.reason))
            }
        }
    }
}
