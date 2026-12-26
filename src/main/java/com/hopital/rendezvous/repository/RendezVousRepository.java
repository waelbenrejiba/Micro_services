package com.hopital.rendezvous.repository;

import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.entity.StatutRendezVous;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public interface RendezVousRepository extends JpaRepository<RendezVous, Long> {

    List<RendezVous> findAllByOrderByDateHeure();

    List<RendezVous> findByPatientIdOrderByDateHeure(UUID patientId);

    List<RendezVous> findByMedecinIdOrderByDateHeure(Long medecinId);

    List<RendezVous> findByPatientIdAndMedecinIdOrderByDateHeure(UUID patientId, Long medecinId);

    List<RendezVous> findByMedecinIdAndDateHeureAndStatut(
            Long medecinId, LocalDateTime dateHeure, StatutRendezVous statut);

    List<RendezVous> findByPatientIdAndDateHeureAndStatut(
            UUID patientId, LocalDateTime dateHeure, StatutRendezVous statut);
}
