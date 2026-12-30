package com.hopital.facturation.kafka;

import com.hopital.facturation.service.FactureService;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/**
 * Pas de try/catch ici : une exception remonte au gestionnaire d'erreurs de
 * {@link KafkaConfig}, qui décide entre nouvel essai et DLT. L'offset n'est
 * validé que si cette méthode se termine normalement.
 */
@Component
public class ConsultationTermineeListener {

    private final FactureService service;

    public ConsultationTermineeListener(FactureService service) {
        this.service = service;
    }

    /**
     * Appelée par Spring Kafka pour chaque message du topic "consultation-terminee"
     * (groupe ms-facturation-service). Le JSON est déjà converti en
     * {@link ConsultationTermineeEvenement} par le JsonDeserializer configuré dans application.yml.
     */
    @KafkaListener(topics = KafkaConfig.TOPIC)
    public void recevoir(ConsultationTermineeEvenement evenement) {
        evenement.verifier();                    // invalide : EvenementInvalideException, donc DLT
        service.creerDepuisEvenement(evenement); // base en panne : exception, donc nouvel essai
    }
}
