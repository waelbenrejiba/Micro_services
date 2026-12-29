package com.hopital.facturation;

import com.hopital.facturation.kafka.ConsultationTermineeEvenement;
import com.hopital.facturation.kafka.ConsultationTermineeListener;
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

import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;

/**
 * Le même événement traité deux fois EN MÊME TEMPS : une fois par le vrai consommateur
 * Kafka, une fois par un appel direct au listener (comme un second consommateur).
 *
 * Pour que la course ait lieu à coup sûr, les deux traitements s'attendent juste après
 * avoir vérifié "cette consultation est-elle déjà facturée ?" : tous deux ont lu "non",
 * tous deux insèrent, et c'est la contrainte unique de la base qui tranche.
 */
class TraitementSimultaneTest extends TestAvecKafka {

    private static final String CONSULTATION = "67a1f0c2e4b0a1b2c3d4ffff";

    @MockitoSpyBean FactureRepository repository;
    @Autowired ConsultationTermineeListener listener;
    @Autowired JdbcTemplate jdbc;
    @Autowired EmbeddedKafkaBroker kafka;

    @Test
    void memeEvenementTraiteDeuxFoisEnMemeTemps() throws Exception {
        CyclicBarrier lesDeuxOntVerifie = new CyclicBarrier(2);
        AtomicInteger verifications = new AtomicInteger();
        doAnswer(appel -> {
            String id = appel.getArgument(0);
            boolean dejaFacturee = factures(id) > 0; // lecture réelle en base
            if (id.equals(CONSULTATION) && verifications.getAndIncrement() < 2) {
                lesDeuxOntVerifie.await(20, TimeUnit.SECONDS); // échoue si le second n'arrive jamais
            }
            return dejaFacturee;
        }).when(repository).existsByConsultationId(anyString());

        ConsultationTermineeEvenement evenement = new ConsultationTermineeEvenement(CONSULTATION, 12L,
                UUID.randomUUID(), 1L, "TERMINEE", Instant.parse("2027-01-11T09:30:00Z"));

        // 1er traitement : un second consommateur (appel direct au listener, dans un autre thread)
        CompletableFuture<Void> direct = CompletableFuture.runAsync(() -> listener.recevoir(evenement));
        // 2e traitement : le vrai consommateur Kafka
        envoyer(CONSULTATION, """
                {"consultationId":"%s","rendezVousId":12,"patientId":"%s","medecinId":1,\
                "statut":"TERMINEE","dateFin":"2027-01-11T09:30:00.000Z"}"""
                .formatted(CONSULTATION, evenement.patientId()));

        direct.get(30, TimeUnit.SECONDS); // aucune exception côté appel direct
        // le gagnant vérifie une fois ; le perdant deux fois (avant d'insérer, puis après le refus de la base)
        await().atMost(Duration.ofSeconds(30)).until(() -> verifications.get() >= 3);

        assertThat(lesDeuxOntVerifie.isBroken()).isFalse();
        assertThat(factures(CONSULTATION)).isEqualTo(1);

        // rien en DLT : un message témoin illisible y part ; une fois lu, tout ce qui précède l'est aussi
        String temoin = "temoin-" + UUID.randomUUID();
        envoyer(temoin, "pas du JSON");
        assertThat(clesDuDltJusquA(temoin)).doesNotContain(CONSULTATION);
        assertThat(factures(CONSULTATION)).isEqualTo(1);
        // aucune erreur côté Kafka non plus : une erreur aurait déclenché un nouvel essai, donc une 4e vérification
        assertThat(verifications.get()).isEqualTo(3);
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
