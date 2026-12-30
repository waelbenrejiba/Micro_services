package com.hopital.rendezvous.client;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Compte de ce service auprès de ms-patient-service, qui n'accepte que ses propres
 * jetons (ceux de ms-medecin-service sont refusés). Sans compte configuré, c'est le
 * jeton de l'utilisateur qui est transmis (voir {@link RelaisJeton}).
 */
@Component
public class ComptePatient {

    public record Identifiants(String username, @JsonProperty("password") String motDePasse) {
    }

    public record Jeton(String access) {
    }

    private final PatientClient patientClient;
    private final Identifiants identifiants;
    private volatile String enTete;

    public ComptePatient(PatientClient patientClient,
                         @Value("${patient.compte.utilisateur:}") String utilisateur,
                         @Value("${patient.compte.mot-de-passe:}") String motDePasse) {
        this.patientClient = patientClient;
        this.identifiants = new Identifiants(utilisateur, motDePasse);
    }

    public boolean estConfigure() {
        return !identifiants.username().isBlank();
    }

    /** En-tête Authorization à envoyer, ou null si aucun compte n'est configuré. */
    String enTete() {
        if (estConfigure() && enTete == null) {
            renouveler();
        }
        return enTete;
    }

    void renouveler() {
        enTete = "Bearer " + patientClient.connecter(identifiants).access();
    }
}
