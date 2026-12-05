package app.Mainfabric

import io.ktor.server.application.*
import io.ktor.server.auth.*
import io.ktor.server.http.content.staticResources
import io.ktor.server.response.*
import io.ktor.server.routing.*

fun Application.configureRouting() {
    val config = environment.config
    val jwtService = JwtService(config)
    val authService = AuthService(config, jwtService, Mailer(config), environment.log)
    val initiativeService = InitiativeService(config)

    routing {
        get("/health") { call.respondText("ok") }

        // Корень ведёт на страницу входа
        get("/") { call.respondRedirect("/registration-page/index.html") }

        authRoutes(authService)
        initiativeRoutes(initiativeService)

        authenticate("auth-jwt") {
            get("/me") { call.respond(MeResponse(call.userId().toString())) }
        }

        // Статика фронтенда из src/main/resources/static
        staticResources("/", "static")
    }
}