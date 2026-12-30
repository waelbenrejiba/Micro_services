package com.hopital.rendezvous.dto;

import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.entity.StatutRendezVous;

import java.time.LocalDateTime;
import java.util.UUID;

public record RendezVousResponse(
        Long id,
        UUID patientId,
        Long medecinId,
        LocalDateTime dateHeure,
        StatutRendezVous statut,
        String motif) {

    public static RendezVousResponse depuis(RendezVous rdv) {
        return new RendezVousResponse(rdv.getId(), rdv.getPatientId(), rdv.getMedecinId(),
                rdv.getDateHeure(), rdv.getStatut(), rdv.getMotif());
    }
}
