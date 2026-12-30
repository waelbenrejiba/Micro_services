package com.hopital.facturation;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Point d'entrée de ms-facturation-service (port 8085).
 *
 * <p>Fonctionnement d'ensemble :
 * <ol>
 *   <li>ms-consultation-service publie sur Kafka (topic "consultation-terminee") chaque
 *       consultation clôturée ;</li>
 *   <li>{@link com.hopital.facturation.kafka.ConsultationTermineeListener} reçoit l'événement et
 *       crée une facture NON_PAYEE au tarif configuré (une seule par consultation) ;</li>
 *   <li>l'API REST /factures (via l'api-gateway) permet au comptable ou à l'admin de lister les
 *       factures et d'enregistrer les paiements, et au patient de consulter les siennes.</li>
 * </ol>
 *
 * <p>Le service s'enregistre dans Eureka, lit sa configuration au config-service (si
 * CONFIG_ENABLED=true) et expose ses métriques à Prometheus sur /actuator/prometheus.
 *
 * <p>Les annotations OpenAPI ci-dessous ajoutent à Swagger le bouton "Authorize", où l'on
 * colle un jeton JWT pour tester l'API.
 */
@SpringBootApplication
@OpenAPIDefinition(security = @SecurityRequirement(name = "jeton"))
@SecurityScheme(name = "jeton", type = SecuritySchemeType.HTTP, scheme = "bearer", bearerFormat = "JWT")
public class FacturationApplication {

    public static void main(String[] args) {
        SpringApplication.run(FacturationApplication.class, args);
    }
}
