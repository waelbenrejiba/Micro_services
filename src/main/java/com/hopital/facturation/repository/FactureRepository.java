package com.hopital.facturation.repository;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.StatutFacture;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface FactureRepository extends JpaRepository<Facture, Long> {

    boolean existsByConsultationId(String consultationId);

    List<Facture> findByStatut(StatutFacture statut, Sort tri);

    List<Facture> findByPatientId(UUID patientId, Sort tri);

    List<Facture> findByPatientIdAndStatut(UUID patientId, StatutFacture statut, Sort tri);
}
