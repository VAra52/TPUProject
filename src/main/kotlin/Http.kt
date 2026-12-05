package app.Mainfabric

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.plugins.cors.routing.*
import java.net.URI

fun Application.configureHttp() {
    val config = environment.config
    val allowAnyHost = config.property("cors.allowAnyHost").getString().toBoolean()
    val origins = config.property("cors.allowedOrigins").getList()

    install(CORS) {
        allowMethod(HttpMethod.Options)
        allowMethod(HttpMethod.Put)
        allowMethod(HttpMethod.Delete)
        allowHeader(HttpHeaders.Authorization)
        allowHeader(HttpHeaders.ContentType)

        if (allowAnyHost) {
            anyHost()   // только для разработки
        } else {
            origins.forEach { origin ->
                val uri = URI(origin)
                val host = if (uri.port != -1) "${uri.host}:${uri.port}" else uri.host
                allowHost(host, schemes = listOf(uri.scheme))
            }
        }
    }
}