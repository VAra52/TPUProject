package app.Mainfabric

import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import io.ktor.server.application.*
import org.flywaydb.core.Flyway
import org.jetbrains.exposed.v1.jdbc.Database

fun Application.configureDatabase() {
    val cfg = environment.config
    val host = cfg.property("database.host").getString()
    val port = cfg.property("database.port").getString()
    val name = cfg.property("database.name").getString()

    val hikari = HikariConfig().apply {
        jdbcUrl = "jdbc:postgresql://$host:$port/$name"
        username = cfg.property("database.user").getString()
        password = cfg.property("database.password").getString()
        maximumPoolSize = cfg.property("database.maxPoolSize").getString().toInt()
        driverClassName = "org.postgresql.Driver"
    }
    val dataSource = HikariDataSource(hikari)

    Flyway.configure()
        .dataSource(dataSource)
        .load()
        .migrate()

    Database.connect(dataSource)

    monitor.subscribe(ApplicationStopped) { dataSource.close() }
}