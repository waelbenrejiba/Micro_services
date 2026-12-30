package com.hopital.facturation.entity;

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

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Une facture par consultation terminée. La contrainte d'unicité sur
 * consultation_id garantit qu'un événement reçu deux fois, même au même
 * instant, ne crée jamais deux factures.
 */
@Entity
@Table(name = "facture", uniqueConstraints =
        @UniqueConstraint(name = "uk_facture_consultation", columnNames = "consultation_id"))
public class Facture {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** ObjectId MongoDB de la consultation (24 caractères hexadécimaux). */
    @Column(name = "consultation_id", nullable = false, length = 64)
    private String consultationId;

    @Column(name = "rendez_vous_id", nullable = false)
    private Long rendezVousId;

    @Column(name = "patient_id", nullable = false)
    private UUID patientId;

    @Column(name = "medecin_id", nullable = false)
    private Long medecinId;

    /** En dinars tunisiens : 3 décimales (millimes). */
    @Column(name = "montant", nullable = false, precision = 10, scale = 3)
    private BigDecimal montant;

    @Enumerated(EnumType.STRING)
    @Column(name = "statut", nullable = false, length = 20)
    private StatutFacture statut;

    @Column(name = "date_emission", nullable = false)
    private LocalDateTime dateEmission;

    @Column(name = "date_paiement")
    private LocalDateTime datePaiement;

    @Enumerated(EnumType.STRING)
    @Column(name = "mode_paiement", length = 20)
    private ModePaiement modePaiement;

    /** Verrou optimiste : deux paiements simultanés de la même facture, un seul passe. */
    @Version
    private Long version;

    protected Facture() {
        // requis par JPA
    }

    /**
     * Nouvelle facture, créée à la réception d'un événement "consultation-terminee".
     * Elle part NON_PAYEE, datée de maintenant. Le montant est copié ici : un changement
     * de tarif ultérieur ne modifie pas les factures déjà émises.
     */
    public Facture(String consultationId, Long rendezVousId, UUID patientId, Long medecinId, BigDecimal montant) {
        this.consultationId = consultationId;
        this.rendezVousId = rendezVousId;
        this.patientId = patientId;
        this.medecinId = medecinId;
        this.montant = montant;
        this.statut = StatutFacture.NON_PAYEE;
        this.dateEmission = LocalDateTime.now();
    }

    /**
     * Passe la facture à PAYEE et note la date et le mode de paiement (mode éventuellement null).
     * Ne vérifie pas si elle était déjà payée : c'est fait avant, dans FactureService.payer.
     */
    public void payer(ModePaiement mode) {
        this.statut = StatutFacture.PAYEE;
        this.datePaiement = LocalDateTime.now();
        this.modePaiement = mode;
    }

    public boolean estPayee() {
        return statut == StatutFacture.PAYEE;
    }

    public Long getId() {
        return id;
    }

    public String getConsultationId() {
        return consultationId;
    }

    public Long getRendezVousId() {
        return rendezVousId;
    }

    public UUID getPatientId() {
        return patientId;
    }

    public Long getMedecinId() {
        return medecinId;
    }

    public BigDecimal getMontant() {
        return montant;
    }

    public StatutFacture getStatut() {
        return statut;
    }

    public LocalDateTime getDateEmission() {
        return dateEmission;
    }

    public LocalDateTime getDatePaiement() {
        return datePaiement;
    }

    public ModePaiement getModePaiement() {
        return modePaiement;
    }
}
