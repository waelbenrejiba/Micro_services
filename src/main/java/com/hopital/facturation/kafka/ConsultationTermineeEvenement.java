package com.hopital.facturation.kafka;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.Instant;
import java.util.UUID;

/**
 * Message publié par ms-consultation-service sur le topic "consultation-terminee".
 * Il ne contient aucun montant : le tarif vient de la configuration de ce service.
 * Un champ ajouté plus tard par le producteur est simplement ignoré.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ConsultationTermineeEvenement(
        String consultationId,
        Long rendezVousId,
        UUID patientId,
        Long medecinId,
        String statut,
        Instant dateFin) {

    public static final String STATUT_TERMINEE = "TERMINEE";

    /** @throws EvenementInvalideException si un champ obligatoire manque ou si la consultation n'est pas terminée */
    public void verifier() {
        if (consultationId == null || consultationId.isBlank()
                || rendezVousId == null || patientId == null || medecinId == null) {
            throw new EvenementInvalideException(
                    "Champ obligatoire absent (consultationId, rendezVousId, patientId, medecinId) : " + this);
        }
        if (!STATUT_TERMINEE.equals(statut)) {
            throw new EvenementInvalideException("Statut " + statut + " au lieu de TERMINEE : " + this);
        }
    }
}
