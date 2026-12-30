package com.hopital.rendezvous.dto;

import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.UUID;

/** Corps de POST /rendezvous et de PUT /rendezvous/{id}. */
public record RendezVousRequest(
        @NotNull(message = "patientId est obligatoire")
        UUID patientId,

        @NotNull(message = "medecinId est obligatoire")
        @Positive(message = "medecinId doit être positif")
        Long medecinId,

        @NotNull(message = "dateHeure est obligatoire")
        @Future(message = "dateHeure doit être dans le futur")
        LocalDateTime dateHeure,

        @Size(max = 255, message = "motif : 255 caractères au maximum")
        String motif) {
}
