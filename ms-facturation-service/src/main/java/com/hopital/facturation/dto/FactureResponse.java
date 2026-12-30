package com.hopital.facturation.dto;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.ModePaiement;
import com.hopital.facturation.entity.StatutFacture;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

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

    public static FactureResponse depuis(Facture f) {
        return new FactureResponse(f.getId(), f.getConsultationId(), f.getRendezVousId(), f.getPatientId(),
                f.getMedecinId(), f.getMontant(), f.getStatut(), f.getDateEmission(), f.getDatePaiement(),
                f.getModePaiement());
    }
}
