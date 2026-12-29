package com.hopital.facturation;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

/**
 * Socle commun des tests : base H2 en mémoire et vrai Kafka embarqué, sans Docker.
 * Les deux classes de test ont la même configuration : Spring ne démarre qu'un contexte.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:facturation_db;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.kafka.bootstrap-servers=${spring.embedded.kafka.brokers}",
        "eureka.client.enabled=false",
        "facturation.tarif-consultation=45.5",
        "security.jwt.secret=" + TestAvecKafka.SECRET,
        "logging.level.org.apache.kafka=WARN",
        "logging.level.kafka=WARN",
        "logging.level.state.change.logger=WARN"
})
@EmbeddedKafka(partitions = 1)
@AutoConfigureMockMvc
@AutoConfigureObservability(tracing = false) // sinon /actuator/prometheus est désactivé pendant les tests
abstract class TestAvecKafka {

    static final String SECRET = "cle-de-test-de-32-caracteres-minimum-ok";

    /** Fabrique un jeton comme ceux de ms-medecin-service ou ms-patient-service. */
    static String jeton(Map<String, Object> claims) {
        return jeton(claims, SECRET);
    }

    static String jeton(Map<String, Object> claims, String secret) {
        NimbusJwtEncoder encodeur = new NimbusJwtEncoder(new ImmutableSecret<>(
                new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256")));
        JwtClaimsSet.Builder contenu = JwtClaimsSet.builder()
                .subject("test")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(3600));
        claims.forEach(contenu::claim);
        return encodeur.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), contenu.build()))
                .getTokenValue();
    }

    static String bearer(Map<String, Object> claims) {
        return "Bearer " + jeton(claims);
    }
}
