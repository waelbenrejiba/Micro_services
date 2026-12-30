package com.hopital.facturation.repository;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.StatutFacture;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

/**
 * Accès à la table "facture" (PostgreSQL facturation-db).
 * Spring Data écrit les requêtes à partir du nom des méthodes ; le tri est passé par
 * l'appelant (FactureService trie toujours des plus récentes aux plus anciennes).
 */
public interface FactureRepository extends JpaRepository<Facture, Long> {

    /** Sert à ignorer un événement Kafka déjà traité (consultation déjà facturée). */
    boolean existsByConsultationId(String consultationId);

    /** Toutes les factures d'un statut (vue comptable : par exemple les impayées). */
    List<Facture> findByStatut(StatutFacture statut, Sort tri);

    /** Toutes les factures d'un patient. */
    List<Facture> findByPatientId(UUID patientId, Sort tri);

    /** Factures d'un patient filtrées par statut. */
    List<Facture> findByPatientIdAndStatut(UUID patientId, StatutFacture statut, Sort tri);
}
