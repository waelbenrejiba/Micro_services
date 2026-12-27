package com.hopital.facturation;

import com.hopital.facturation.kafka.KafkaConfig;
import com.hopital.facturation.repository.FactureRepository;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.CannotCreateTransactionException;

import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;

/**
 * Base indisponible : l'événement est réessayé (1 s, 2 s, 4 s...) puis traité quand la base revient.
 * Il ne part jamais en DLT, contrairement à une donnée refusée par la base.
 * Même espion que TraitementSimultaneTest : Spring réutilise le même contexte.
 */
class PanneBaseTest extends TestAvecKafka {

    private static final String CONSULTATION = "67a1f0c2e4b0a1b2c3d4eeee";

    @MockitoSpyBean FactureRepository repository;
    @Autowired JdbcTemplate jdbc;
    @Autowired EmbeddedKafkaBroker kafka;

    @Test
    void panneDeLaBaseEstReessayeeEtJamaisMiseEnDlt() {
        AtomicInteger appels = new AtomicInteger();
        doAnswer(appel -> {
            String id = appel.getArgument(0);
            if (id.equals(CONSULTATION) && appels.incrementAndGet() <= 3) {
                // ce que lève Spring quand il ne peut pas obtenir de connexion à la base
                throw new CannotCreateTransactionException("Base arrêtée (simulée)");
            }
            return factures(id) > 0; // lecture réelle en base
        }).when(repository).existsByConsultationId(anyString());

        envoyer(CONSULTATION, """
                {"consultationId":"%s","rendezVousId":12,"patientId":"%s","medecinId":1,\
                "statut":"TERMINEE","dateFin":"2027-01-11T09:30:00.000Z"}"""
                .formatted(CONSULTATION, UUID.randomUUID()));

        // 3 échecs puis succès : 1 s + 2 s + 4 s d'attente entre les essais
        await().atMost(Duration.ofSeconds(30)).until(() -> factures(CONSULTATION) == 1);
        assertThat(appels.get()).isGreaterThanOrEqualTo(4);

        String temoin = "temoin-" + UUID.randomUUID();
        envoyer(temoin, "pas du JSON");
        assertThat(clesDuDltJusquA(temoin)).doesNotContain(CONSULTATION);
    }

    private int factures(String consultationId) {
        return jdbc.queryForObject("select count(*) from facture where consultation_id = ?", Integer.class,
                consultationId);
    }

    private void envoyer(String cle, String json) {
        Map<String, Object> config = KafkaTestUtils.producerProps(kafka);
        var producteur = new DefaultKafkaProducerFactory<>(config, new StringSerializer(), new StringSerializer());
        try {
            new KafkaTemplate<>(producteur).send(KafkaConfig.TOPIC, cle, json).join();
        } finally {
            producteur.destroy();
        }
    }

    /** Lit le DLT jusqu'au message témoin : tout ce qui a été mis en DLT avant lui est alors lu. */
    private Set<String> clesDuDltJusquA(String temoin) {
        Map<String, Object> config = KafkaTestUtils.consumerProps("lecteur-dlt-" + UUID.randomUUID(), "false", kafka);
        Set<String> cles = new HashSet<>();
        try (Consumer<String, String> lecteur = new DefaultKafkaConsumerFactory<>(config,
                new StringDeserializer(), new StringDeserializer()).createConsumer()) {
            lecteur.subscribe(List.of(KafkaConfig.TOPIC_DLT));
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                for (ConsumerRecord<String, String> m : KafkaTestUtils.getRecords(lecteur, Duration.ofSeconds(1))) {
                    cles.add(m.key());
                }
                return cles.contains(temoin);
            });
        }
        return cles;
    }
}
