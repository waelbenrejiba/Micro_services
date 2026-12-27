package com.hopital.facturation;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.StatutFacture;
import com.hopital.facturation.kafka.KafkaConfig;
import com.hopital.facturation.repository.FactureRepository;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.utils.KafkaTestUtils;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/** Envoie de vrais messages Kafka, en JSON brut et sans en-tête de type, comme kafkajs. */
class ConsultationTermineeKafkaTest extends TestAvecKafka {

    private static final AtomicInteger compteur = new AtomicInteger();

    @Autowired EmbeddedKafkaBroker kafka;
    @Autowired FactureRepository repository;

    @Test
    void evenementCreeUneFactureNonPayeeAuTarifConfigure() {
        String consultationId = nouvelId();
        UUID patientId = UUID.randomUUID();

        envoyer(consultationId, evenement(consultationId, patientId));

        Facture facture = attendreFacture(consultationId);
        assertThat(facture.getStatut()).isEqualTo(StatutFacture.NON_PAYEE);
        assertThat(facture.getMontant()).isEqualByComparingTo(new BigDecimal("45.500"));
        assertThat(facture.getMontant().scale()).isEqualTo(3);
        assertThat(facture.getPatientId()).isEqualTo(patientId);
        assertThat(facture.getRendezVousId()).isEqualTo(12L);
        assertThat(facture.getMedecinId()).isEqualTo(1L);
        assertThat(facture.getDatePaiement()).isNull();
    }

    @Test
    void evenementRecuDeuxFoisNeCreeQuUneFacture() {
        String consultationId = nouvelId();
        String message = evenement(consultationId, UUID.randomUUID());
        String temoin = nouvelId(); // envoyé après les doublons : prouve qu'ils ont été traités

        envoyer(consultationId, message);
        envoyer(consultationId, message);
        envoyer(temoin, evenement(temoin, UUID.randomUUID()));

        attendreFacture(temoin);
        assertThat(repository.findAll().stream().filter(f -> f.getConsultationId().equals(consultationId)))
                .hasSize(1);
    }

    @Test
    void messageInvalideVaEnDltEtLeSuivantEstTraite() {
        String illisible = nouvelId();
        String incomplet = nouvelId();
        String patientInvalide = nouvelId();
        String valide = nouvelId();

        envoyer(illisible, "ceci n'est pas du JSON");
        envoyer(incomplet, "{\"consultationId\":\"" + incomplet + "\",\"statut\":\"TERMINEE\"}");
        envoyer(patientInvalide, evenement(patientInvalide, null).replace("\"patientId\":null", "\"patientId\":\"abc\""));
        envoyer(valide, evenement(valide, UUID.randomUUID()));

        attendreFacture(valide);
        Map<String, ConsumerRecord<String, String>> dlt = lireDlt(List.of(illisible, incomplet, patientInvalide));
        assertThat(dlt.get(illisible).value()).isEqualTo("ceci n'est pas du JSON"); // recopié tel quel
        assertThat(dlt.get(incomplet).value()).contains(incomplet);
        assertThat(repository.existsByConsultationId(incomplet)).isFalse();
        assertThat(repository.existsByConsultationId(patientInvalide)).isFalse();
    }

    @Test
    void donneeRefuseeParLaBaseVaEnDltSansNouvelEssaiEtLeSuivantEstTraite() {
        // la colonne consultation_id fait 64 caractères : la base refuse l'insertion
        String tropLong = "x".repeat(70);
        String valide = nouvelId();

        envoyer(tropLong, evenement(tropLong, UUID.randomUUID()));
        envoyer(valide, evenement(valide, UUID.randomUUID()));

        // si l'erreur était réessayée sans limite, le message suivant ne serait jamais traité
        attendreFacture(valide);
        ConsumerRecord<String, String> enDlt = lireDlt(List.of(tropLong)).get(tropLong);
        assertThat(enDlt.value()).contains(tropLong);
        assertThat(entetes(enDlt)).contains("kafka_dlt-exception-cause-fqcn=org.springframework.dao.DataIntegrityViolationException");
        assertThat(repository.existsByConsultationId(tropLong)).isFalse();
    }

    @Test
    void statutAutreQueTermineeVaEnDltSansFacture() {
        String enCours = nouvelId();
        String valide = nouvelId();

        envoyer(enCours, evenement(enCours, UUID.randomUUID()).replace("\"TERMINEE\"", "\"EN_COURS\""));
        envoyer(valide, evenement(valide, UUID.randomUUID()));

        attendreFacture(valide);
        ConsumerRecord<String, String> enDlt = lireDlt(List.of(enCours)).get(enCours);
        assertThat(enDlt.value()).contains("EN_COURS");
        assertThat(entetes(enDlt)).contains("kafka_dlt-exception-cause-fqcn=com.hopital.facturation.kafka.EvenementInvalideException");
        assertThat(repository.existsByConsultationId(enCours)).isFalse();
    }

    @Test
    void champInconnuEstIgnore() {
        String consultationId = nouvelId();
        envoyer(consultationId, evenement(consultationId, UUID.randomUUID())
                .replace("{", "{\"champAjouteParLeProducteur\":42,"));

        attendreFacture(consultationId);
    }

    // ----- outils -----

    /** Un ObjectId MongoDB : 24 caractères hexadécimaux. */
    private static String nouvelId() {
        return String.format("67a1f0c2e4b0a1b2c3%06x", compteur.incrementAndGet());
    }

    private static String evenement(String consultationId, UUID patientId) {
        return """
                {"consultationId":"%s","rendezVousId":12,"patientId":%s,"medecinId":1,\
                "statut":"TERMINEE","dateFin":"2027-01-11T09:30:00.000Z"}"""
                .formatted(consultationId, patientId == null ? "null" : "\"" + patientId + "\"");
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

    private Facture attendreFacture(String consultationId) {
        await().atMost(Duration.ofSeconds(30)).until(() -> repository.existsByConsultationId(consultationId));
        return repository.findAll().stream()
                .filter(f -> f.getConsultationId().equals(consultationId)).findFirst().orElseThrow();
    }

    /** Lit le topic DLT jusqu'à y trouver toutes les clés attendues. */
    private Map<String, ConsumerRecord<String, String>> lireDlt(List<String> cles) {
        Map<String, Object> config = KafkaTestUtils.consumerProps("lecteur-dlt-" + nouvelId(), "false", kafka);
        Map<String, ConsumerRecord<String, String>> recus = new HashMap<>();
        try (Consumer<String, String> lecteur = new DefaultKafkaConsumerFactory<>(config,
                new StringDeserializer(), new StringDeserializer()).createConsumer()) {
            lecteur.subscribe(List.of(KafkaConfig.TOPIC_DLT));
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                for (ConsumerRecord<String, String> m : KafkaTestUtils.getRecords(lecteur, Duration.ofSeconds(1))) {
                    recus.put(m.key(), m);
                }
                return recus.keySet().containsAll(cles);
            });
        }
        return recus;
    }

    /** En-têtes ajoutés par Spring Kafka au message mis en DLT (dont la classe de l'exception). */
    private static String entetes(ConsumerRecord<String, String> message) {
        StringBuilder texte = new StringBuilder();
        message.headers().forEach(h -> texte.append(h.key()).append('=')
                .append(new String(h.value(), StandardCharsets.UTF_8)).append('\n'));
        return texte.toString();
    }
}
