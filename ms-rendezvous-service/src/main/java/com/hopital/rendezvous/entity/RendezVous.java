package com.hopital.rendezvous.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Les deux contraintes d'unicité empêchent un double rendez-vous même si deux
 * requêtes arrivent exactement en même temps. La colonne creneau_actif vaut
 * TRUE pour un rendez-vous confirmé et NULL une fois annulé : comme SQL ne
 * considère pas deux NULL comme égaux, un créneau annulé redevient libre.
 */
@Entity
@Table(name = "rendez_vous", uniqueConstraints = {
        @UniqueConstraint(name = "uk_medecin_creneau",
                columnNames = {"medecin_id", "date_heure", "creneau_actif"}),
        @UniqueConstraint(name = "uk_patient_creneau",
                columnNames = {"patient_id", "date_heure", "creneau_actif"})
})
public class RendezVous {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "patient_id", nullable = false)
    private UUID patientId;

    @Column(name = "medecin_id", nullable = false)
    private Long medecinId;

    @Column(name = "date_heure", nullable = false)
    private LocalDateTime dateHeure;

    @Enumerated(EnumType.STRING)
    @Column(name = "statut", nullable = false, length = 20)
    private StatutRendezVous statut;

    /** Facultatif : les rendez-vous pris avant l'ajout de ce champ n'en ont pas. */
    @Column(name = "motif")
    private String motif;

    @Column(name = "creneau_actif")
    private Boolean creneauActif;

    /** Verrou optimiste : refuse deux modifications simultanées du même rendez-vous. */
    @Version
    private Long version;

    protected RendezVous() {
        // requis par JPA
    }

    public RendezVous(UUID patientId, Long medecinId, LocalDateTime dateHeure) {
        this.patientId = patientId;
        this.medecinId = medecinId;
        this.dateHeure = dateHeure;
        this.statut = StatutRendezVous.CONFIRME;
        this.creneauActif = Boolean.TRUE;
    }

    public void modifier(UUID patientId, Long medecinId, LocalDateTime dateHeure) {
        this.patientId = patientId;
        this.medecinId = medecinId;
        this.dateHeure = dateHeure;
    }

    public void annuler() {
        this.statut = StatutRendezVous.ANNULE;
        this.creneauActif = null;
    }

    public boolean estAnnule() {
        return statut == StatutRendezVous.ANNULE;
    }

    public Long getId() {
        return id;
    }

    public UUID getPatientId() {
        return patientId;
    }

    public Long getMedecinId() {
        return medecinId;
    }

    public LocalDateTime getDateHeure() {
        return dateHeure;
    }

    public String getMotif() {
        return motif;
    }

    public void setMotif(String motif) {
        this.motif = motif;
    }

    public StatutRendezVous getStatut() {
        return statut;
    }
}
