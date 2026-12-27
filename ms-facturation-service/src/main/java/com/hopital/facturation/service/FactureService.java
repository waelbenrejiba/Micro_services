package com.hopital.facturation.service;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.entity.ModePaiement;
import com.hopital.facturation.entity.StatutFacture;
import com.hopital.facturation.exception.AccesInterditException;
import com.hopital.facturation.exception.FactureDejaPayeeException;
import com.hopital.facturation.exception.RessourceIntrouvableException;
import com.hopital.facturation.kafka.ConsultationTermineeEvenement;
import com.hopital.facturation.repository.FactureRepository;
import com.hopital.facturation.security.Utilisateur;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;

/**
 * Pas de @Transactional ici, comme dans ms-rendezvous-service : chaque appel au
 * repository a sa propre transaction. C'est ce qui permet de rattraper la
 * violation d'unicité APRÈS l'annulation de la transaction qui l'a provoquée.
 */
@Service
public class FactureService {

    private static final Logger log = LoggerFactory.getLogger(FactureService.class);
    private static final Sort PLUS_RECENTES_D_ABORD = Sort.by(Sort.Direction.DESC, "dateEmission", "id");

    private final FactureRepository repository;
    private final BigDecimal tarifConsultation;

    public FactureService(FactureRepository repository,
                          @Value("${facturation.tarif-consultation}") BigDecimal tarifConsultation) {
        this.repository = repository;
        this.tarifConsultation = tarifConsultation.setScale(3, RoundingMode.HALF_UP);
    }

    /** Idempotent : un événement reçu deux fois ne crée qu'une facture, sans erreur. */
    public void creerDepuisEvenement(ConsultationTermineeEvenement evenement) {
        String consultationId = evenement.consultationId();
        if (repository.existsByConsultationId(consultationId)) {
            log.info("Consultation {} déjà facturée : événement en double ignoré", consultationId);
            return;
        }
        try {
            Facture facture = repository.saveAndFlush(new Facture(consultationId, evenement.rendezVousId(),
                    evenement.patientId(), evenement.medecinId(), tarifConsultation));
            log.info("Facture {} créée pour la consultation {} : {} DT", facture.getId(), consultationId,
                    facture.getMontant());
        } catch (DataIntegrityViolationException e) {
            // Le même événement traité au même instant ailleurs : la contrainte unique a tranché.
            // La transaction de saveAndFlush est déjà annulée, on relit la base dans une nouvelle.
            if (!repository.existsByConsultationId(consultationId)) {
                throw e; // autre problème de données : on ne le cache pas
            }
            log.info("Consultation {} facturée en parallèle : doublon ignoré", consultationId);
        }
    }

    /** Pour un patient, la facture d'un autre est "introuvable" : on ne révèle pas qu'elle existe. */
    public Facture trouver(Long id, Utilisateur utilisateur) {
        Facture facture = repository.findById(id)
                .orElseThrow(() -> new RessourceIntrouvableException("Facture " + id + " introuvable"));
        if (utilisateur.estPatient() && !facture.getPatientId().equals(utilisateur.patientId())) {
            throw new RessourceIntrouvableException("Facture " + id + " introuvable");
        }
        return facture;
    }

    /** Plus récentes d'abord. Un patient ne reçoit que les siennes. */
    public List<Facture> lister(StatutFacture statut, Utilisateur utilisateur) {
        if (utilisateur.estPatient()) {
            return listerDuPatient(utilisateur.patientId(), statut);
        }
        return statut == null
                ? repository.findAll(PLUS_RECENTES_D_ABORD)
                : repository.findByStatut(statut, PLUS_RECENTES_D_ABORD);
    }

    public List<Facture> listerParPatient(UUID patientId, Utilisateur utilisateur) {
        if (utilisateur.estPatient() && !patientId.equals(utilisateur.patientId())) {
            throw new AccesInterditException("Vous ne pouvez consulter que vos propres factures");
        }
        return listerDuPatient(patientId, null);
    }

    public Facture payer(Long id, ModePaiement mode) {
        Facture facture = repository.findById(id)
                .orElseThrow(() -> new RessourceIntrouvableException("Facture " + id + " introuvable"));
        if (facture.estPayee()) {
            throw new FactureDejaPayeeException("La facture " + id + " est déjà payée");
        }
        facture.payer(mode);
        return repository.saveAndFlush(facture);
    }

    private List<Facture> listerDuPatient(UUID patientId, StatutFacture statut) {
        return statut == null
                ? repository.findByPatientId(patientId, PLUS_RECENTES_D_ABORD)
                : repository.findByPatientIdAndStatut(patientId, statut, PLUS_RECENTES_D_ABORD);
    }
}
