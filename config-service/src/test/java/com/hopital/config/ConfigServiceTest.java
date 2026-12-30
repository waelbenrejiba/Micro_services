package com.hopital.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/** Le serveur répond comme il le fait pour ms-facturation-service à son démarrage. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ConfigServiceTest {

    @Autowired TestRestTemplate http;

    @Test
    void sertLaConfigurationDUnService() {
        String reponse = http.getForObject("/ms-facturation-service/default", String.class);

        assertThat(reponse)
                .contains("configurations/ms-facturation-service.yml")
                .contains("configurations/application.yml")
                // le placeholder est transmis tel quel : le service le résout avec ses propres variables
                .contains("${TARIF_CONSULTATION:60.000}");
    }

    @Test
    void aucunSecretDansLesFichiersServis() {
        for (String service : new String[]{"api-gateway", "ms-medecin-service", "ms-rendezvous-service",
                "ms-facturation-service"}) {
            String reponse = http.getForObject("/" + service + "/default", String.class).toLowerCase();
            assertThat(reponse).doesNotContain("password", "secret", "mot-de-passe");
        }
    }

    @Test
    void pasDeTracageCarPasDeZipkin() {
        for (String service : new String[]{"api-gateway", "ms-medecin-service", "ms-rendezvous-service",
                "ms-facturation-service"}) {
            String reponse = http.getForObject("/" + service + "/default", String.class).toLowerCase();
            assertThat(reponse).doesNotContain("zipkin", "tracing", "observation-enabled");
        }
    }

    @Test
    void garderLesValeursDeMain() {
        assertThat(http.getForObject("/api-gateway/default", String.class))
                .contains("\"spring.cloud.gateway.httpclient.response-timeout\":\"8s\"");
    }
}
