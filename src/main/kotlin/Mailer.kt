package app.Mainfabric

import io.ktor.server.config.ApplicationConfig
import jakarta.mail.Authenticator
import jakarta.mail.Message
import jakarta.mail.PasswordAuthentication
import jakarta.mail.Session
import jakarta.mail.Transport
import jakarta.mail.internet.InternetAddress
import jakarta.mail.internet.MimeMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Properties

class Mailer(config: ApplicationConfig) {
    val enabled = config.property("mail.enabled").getString().toBoolean()
    private val host = config.property("mail.host").getString()
    private val port = config.property("mail.port").getString()
    private val security = config.property("mail.security").getString().lowercase()   // ssl или starttls
    private val username = config.property("mail.username").getString()
    private val password = config.property("mail.password").getString()
    private val fromAddress = config.property("mail.from").getString()

    private val session: Session by lazy {
        val props = Properties().apply {
            put("mail.smtp.host", host)
            put("mail.smtp.port", port)
            put("mail.smtp.auth", "true")
            put("mail.smtp.connectiontimeout", "10000")
            put("mail.smtp.timeout", "10000")
            put("mail.smtp.writetimeout", "10000")
            if (security == "ssl") put("mail.smtp.ssl.enable", "true")
            else put("mail.smtp.starttls.enable", "true")
        }
        Session.getInstance(props, object : Authenticator() {
            override fun getPasswordAuthentication() = PasswordAuthentication(username, password)
        })
    }

    suspend fun sendLoginCode(to: String, code: String, ttlMinutes: Long) = withContext(Dispatchers.IO) {
        sendMessage(
            to = to,
            subject = "Код входа в «Инициативы ТПУ»",
            text = "Ваш код для входа «Инициативы ТПУ»: $code\n\n" +
                    "Код действует $ttlMinutes минут. Если вы не запрашивали вход, просто проигнорируйте это письмо."
        )
    }

    /** Сообщает автору результат модерации его инициативы. */
    suspend fun sendModerationResult(
        to: String,
        title: String,
        approved: Boolean,
        reason: String? = null
    ) = withContext(Dispatchers.IO) {
        if (approved) {
            sendMessage(
                to = to,
                subject = "Инициатива опубликована — Инициативы ТПУ",
                text = "Здравствуйте!\n\n" +
                        "Ваша инициатива «$title» прошла модерацию и опубликована на сайте «Инициативы ТПУ».\n\n" +
                        "Теперь студенты могут подписывать её в течение 30 дней.\n\n" +
                        "— Центр инициатив ТПУ"
            )
        } else {
            sendMessage(
                to = to,
                subject = "Инициатива отклонена — Инициативы ТПУ",
                text = "Здравствуйте!\n\n" +
                        "Ваша инициатива «$title» не прошла модерацию.\n\n" +
                        "Причина: ${reason ?: "не указана"}\n\n" +
                        "Вы можете доработать идею и отправить новую инициативу.\n\n" +
                        "— Центр инициатив ТПУ"
            )
        }
    }

    private fun sendMessage(to: String, subject: String, text: String) {
        val message = MimeMessage(session).apply {
            setFrom(InternetAddress(fromAddress, "Инициативы ТПУ", "UTF-8"))
            setRecipient(Message.RecipientType.TO, InternetAddress(to))
            setSubject(subject, "UTF-8")
            setText(text, "UTF-8")
        }
        Transport.send(message)
    }
}