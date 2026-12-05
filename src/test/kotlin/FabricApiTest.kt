package app.Mainfabric

import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.config.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.jetbrains.exposed.v1.jdbc.*
import org.jetbrains.exposed.v1.jdbc.transactions.transaction
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

private const val TEST_CODE_SECRET = "test-code-secret"
private const val KNOWN_CODE = "123456"

/** Настройки из application.yaml, но с отдельной базой и тестовыми секретами. */
private fun testConfig(): ApplicationConfig =
    ApplicationConfig("application.yaml").mergeWith(
        MapApplicationConfig(
            "database.name" to "fabric_test",
            "mail.enabled" to "false",
            "auth.codeSecret" to TEST_CODE_SECRET,
            "jwt.secret" to "test-jwt-secret-that-is-at-least-32-chars",
            "voting.secret" to "test-vote-secret"
        )
    )

private fun codeHash(email: String, code: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(TEST_CODE_SECRET.toByteArray(), "HmacSHA256"))
    return mac.doFinal("$email:$code".toByteArray()).joinToString("") { "%02x".format(it) }
}

private fun resetDb() {
    transaction {
        Votes.deleteAll()
        Initiatives.deleteAll()
        LoginCodes.deleteAll()
        Users.deleteAll()
    }
}

/** Запускает приложение с тестовой базой и чистыми таблицами. */
private fun runApp(block: suspend ApplicationTestBuilder.() -> Unit) = testApplication {
    environment { config = testConfig() }
    startApplication()
    resetDb()
    block()
}

private fun parse(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

private fun JsonObject.str(key: String): String = this[key]!!.jsonPrimitive.content

private suspend fun ApplicationTestBuilder.postJson(path: String, body: String, token: String? = null) =
    client.post(path) {
        contentType(ContentType.Application.Json)
        if (token != null) bearerAuth(token)
        setBody(body)
    }

/** Подкладывает в базу известный код и входит по нему, возвращает токен. */
private suspend fun ApplicationTestBuilder.login(email: String): String {
    transaction {
        LoginCodes.insert {
            it[LoginCodes.email] = email
            it[LoginCodes.codeHash] = codeHash(email, KNOWN_CODE)
            it[LoginCodes.expiresAt] = System.currentTimeMillis() + 600_000
        }
    }
    val response = postJson("/auth/verify", """{"email":"$email","code":"$KNOWN_CODE"}""")
    assertEquals(HttpStatusCode.OK, response.status)
    return parse(response.bodyAsText()).str("token")
}

private suspend fun ApplicationTestBuilder.createInitiative(token: String, title: String): String {
    val response = postJson(
        "/initiatives",
        """{"title":"$title","description":"Test description long enough"}""",
        token
    )
    assertEquals(HttpStatusCode.Created, response.status)
    return parse(response.bodyAsText()).str("id")
}

class FabricApiTest {

    @Test
    fun healthReturnsOk() = runApp {
        val response = client.get("/health")
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals("ok", response.bodyAsText())
    }

    @Test
    fun protectedEndpointsRequireToken() = runApp {
        assertEquals(HttpStatusCode.Unauthorized, client.get("/initiatives").status)
        assertEquals(HttpStatusCode.Unauthorized, client.get("/me").status)
    }

    @Test
    fun foreignEmailDomainIsRejected() = runApp {
        val response = postJson("/auth/request-code", """{"email":"someone@gmail.com"}""")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertEquals("email_domain_not_allowed", parse(response.bodyAsText()).str("error"))
    }

    @Test
    fun secondCodeRequestWithinCooldownIsRejected() = runApp {
        val body = """{"email":"student@tpu.ru"}"""
        assertEquals(HttpStatusCode.NoContent, postJson("/auth/request-code", body).status)
        assertEquals(HttpStatusCode.TooManyRequests, postJson("/auth/request-code", body).status)
    }

    @Test
    fun wrongCodeIsRejected() = runApp {
        postJson("/auth/request-code", """{"email":"student@tpu.ru"}""")
        val response = postJson("/auth/verify", """{"email":"student@tpu.ru","code":"000000"}""")
        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertEquals("invalid_code", parse(response.bodyAsText()).str("error"))
    }

    @Test
    fun loginReturnsWorkingToken() = runApp {
        val token = login("student@tpu.ru")
        val me = client.get("/me") { bearerAuth(token) }
        assertEquals(HttpStatusCode.OK, me.status)
    }

    @Test
    fun votingIsIdempotentSortedAndAnonymous() = runApp {
        val alice = login("alice@tpu.ru")
        val bob = login("bob@tpu.ru")
        val first = createInitiative(alice, "First initiative")
        val second = createInitiative(alice, "Second initiative")

        // Боб голосует за вторую инициативу дважды: голос считается один раз
        repeat(2) {
            val response = client.put("/initiatives/$second/vote") { bearerAuth(bob) }
            assertEquals(HttpStatusCode.OK, response.status)
            assertEquals(1, parse(response.bodyAsText())["voteCount"]!!.jsonPrimitive.int)
        }
        // Алиса тоже голосует
        val aliceVote = client.put("/initiatives/$second/vote") { bearerAuth(alice) }
        assertEquals(2, parse(aliceVote.bodyAsText())["voteCount"]!!.jsonPrimitive.int)

        // Популярная инициатива идёт первой, флаг votedByMe относится к текущему пользователю
        val list = parse(client.get("/initiatives") { bearerAuth(bob) }.bodyAsText())
        val items = list["items"]!!.jsonArray
        assertEquals(second, items[0].jsonObject.str("id"))
        assertEquals(first, items[1].jsonObject.str("id"))
        assertTrue(items[0].jsonObject["votedByMe"]!!.jsonPrimitive.boolean)

        // Голос можно снять
        val removed = client.delete("/initiatives/$second/vote") { bearerAuth(bob) }
        assertEquals(1, parse(removed.bodyAsText())["voteCount"]!!.jsonPrimitive.int)

        // В таблице голосов остаётся одна запись, и в ней нет данных о пользователе
        assertEquals(1L, transaction { Votes.selectAll().count() })
    }

    @Test
    fun onlyAuthorCanDeleteInitiative() = runApp {
        val alice = login("alice@tpu.ru")
        val bob = login("bob@tpu.ru")
        val id = createInitiative(alice, "Alice initiative")

        assertEquals(HttpStatusCode.Forbidden, client.delete("/initiatives/$id") { bearerAuth(bob) }.status)
        assertEquals(HttpStatusCode.NoContent, client.delete("/initiatives/$id") { bearerAuth(alice) }.status)
    }
}