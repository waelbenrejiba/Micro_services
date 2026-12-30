package com.hopital.facturation.kafka;

import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.ByteArraySerializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.serializer.DelegatingByTypeSerializer;
import org.springframework.kafka.support.serializer.JsonSerializer;
import org.springframework.util.backoff.ExponentialBackOff;

import java.util.Map;

/**
 * Deux sortes d'erreurs :
 * - message invalide (JSON illisible, champ manquant, statut autre que TERMINEE) ou donnée
 *   refusée par la base (ex. identifiant trop long) : réessayer ne sert à rien,
 *   il part tout de suite dans le topic DLT et le message suivant est traité ;
 * - panne temporaire (base arrêtée...) : nouvel essai après 1 s, 2 s, 4 s... jusqu'à 30 s
 *   entre deux essais, sans limite. L'événement n'est jamais perdu ni mis en DLT.
 */
@Configuration
public class KafkaConfig {

    /** Topic écouté, alimenté par ms-consultation-service (même nom côté Node.js). */
    public static final String TOPIC = "consultation-terminee";
    /** "Dead letter topic" : les messages impossibles à traiter y sont mis de côté pour analyse. */
    public static final String TOPIC_DLT = "consultation-terminee-dlt";

    /** Crée les deux topics au démarrage s'ils n'existent pas (1 partition, 1 réplique : un seul broker). */
    @Bean
    NewTopic topicConsultationTerminee() {
        return TopicBuilder.name(TOPIC).partitions(1).replicas(1).build();
    }

    @Bean
    NewTopic topicConsultationTermineeDlt() {
        return TopicBuilder.name(TOPIC_DLT).partitions(1).replicas(1).build();
    }

    @Bean
    DefaultErrorHandler gestionErreursKafka(KafkaTemplate<String, Object> versDlt) {
        // partition -1 : Kafka choisit, le topic DLT n'a pas besoin d'autant de partitions que l'original
        DeadLetterPublishingRecoverer recuperation = new DeadLetterPublishingRecoverer(versDlt,
                (message, erreur) -> new TopicPartition(TOPIC_DLT, -1));

        ExponentialBackOff delai = new ExponentialBackOff(1000, 2);
        delai.setMaxInterval(30_000);
        delai.setMaxElapsedTime(Long.MAX_VALUE); // jamais d'abandon sur une panne temporaire

        DefaultErrorHandler gestion = new DefaultErrorHandler(recuperation, delai);
        // DeserializationException (JSON illisible) est déjà dans la liste par défaut.
        // DataIntegrityViolationException n'arrive ici que si ce n'est pas un doublon
        // (le doublon est absorbé par FactureService) : la donnée elle-même est refusée.
        // Une base arrêtée lève une autre exception, qui reste réessayée sans limite.
        gestion.addNotRetryableExceptions(EvenementInvalideException.class,
                DataIntegrityViolationException.class);
        return gestion;
    }

    /**
     * Producteur du topic DLT. Un message illisible y est recopié tel quel (octets bruts),
     * un message lisible mais incomplet y est réécrit en JSON.
     */
    @Bean
    KafkaTemplate<String, Object> kafkaTemplateDlt(@Value("${spring.kafka.bootstrap-servers}") String serveurs) {
        JsonSerializer<Object> json = new JsonSerializer<>();
        json.setAddTypeInfo(false);
        DelegatingByTypeSerializer valeurs = new DelegatingByTypeSerializer(Map.of(
                byte[].class, new ByteArraySerializer(),
                ConsultationTermineeEvenement.class, json));
        Map<String, Object> config = Map.of(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, serveurs);
        return new KafkaTemplate<>(new DefaultKafkaProducerFactory<>(config, new StringSerializer(), valeurs));
    }
}
