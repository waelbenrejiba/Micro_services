package com.hopital.facturation.dto;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.ModePaiement;
import com.hopital.facturation.entity.StatutFacture;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Facture telle que renvoyée en JSON par l'API.
 *
 * <p>On ne renvoie jamais l'entité JPA directement : le champ technique "version"
 * (verrou optimiste) reste interne, et le format de l'API ne change pas si l'entité évolue.
 *
 * @param consultationId identifiant MongoDB de la consultation facturée
 * @param montant        en dinars tunisiens, 3 décimales
 * @param datePaiement   null tant que la facture n'est pas payée
 * @param modePaiement   null tant que la facture n'est pas payée, ou si aucun mode n'a été donné
 */
public record FactureResponse(
        Long id,
        String consultationId,
        Long rendezVousId,
        UUID patientId,
        Long medecinId,
        BigDecimal montant,
        StatutFacture statut,
        LocalDateTime dateEmission,
        LocalDateTime datePaiement,
        ModePaiement modePaiement) {

    /** Copie les champs de l'entité dans le DTO. */
    public static FactureResponse depuis(Facture f) {
        return new FactureResponse(f.getId(), f.getConsultationId(), f.getRendezVousId(), f.getPatientId(),
                f.getMedecinId(), f.getMontant(), f.getStatut(), f.getDateEmission(), f.getDatePaiement(),
                f.getModePaiement());
    }
}
