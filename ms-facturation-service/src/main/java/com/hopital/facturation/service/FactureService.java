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
    /** "id" départage deux factures émises à la même seconde : l'ordre reste stable. */
    private static final Sort PLUS_RECENTES_D_ABORD = Sort.by(Sort.Direction.DESC, "dateEmission", "id");

    private final FactureRepository repository;
    /** Prix d'une consultation (facturation.tarif-consultation), arrondi aux millimes. */
    private final BigDecimal tarifConsultation;

    public FactureService(FactureRepository repository,
                          @Value("${facturation.tarif-consultation}") BigDecimal tarifConsultation) {
        this.repository = repository;
        this.tarifConsultation = tarifConsultation.setScale(3, RoundingMode.HALF_UP);
    }

    /**
     * Idempotent : un événement reçu deux fois ne crée qu'une facture, sans erreur.
     * Kafka garantit "au moins une fois" : un même message peut revenir (redémarrage,
     * nouvel essai après panne), d'où les deux protections contre le doublon ci-dessous.
     */
    public void creerDepuisEvenement(ConsultationTermineeEvenement evenement) {
        String consultationId = evenement.consultationId();
        // 1re protection : cas courant, l'événement a déjà été traité plus tôt
        if (repository.existsByConsultationId(consultationId)) {
            log.info("Consultation {} déjà facturée : événement en double ignoré", consultationId);
            return;
        }
        try {
            // 2e protection : la contrainte unique sur consultation_id, si deux traitements
            // passent le test ci-dessus en même temps. saveAndFlush force l'INSERT tout de suite,
            // pour que l'erreur éventuelle arrive ici et non plus tard.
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

    /**
     * Factures d'un patient précis. Ici l'identifiant est dans l'URL : un patient qui demande
     * celles d'un autre reçoit un refus explicite (403).
     */
    public List<Facture> listerParPatient(UUID patientId, Utilisateur utilisateur) {
        if (utilisateur.estPatient() && !patientId.equals(utilisateur.patientId())) {
            throw new AccesInterditException("Vous ne pouvez consulter que vos propres factures");
        }
        return listerDuPatient(patientId, null);
    }

    /**
     * Enregistre le paiement. Le rôle (COMPTABLE ou ADMIN) est déjà vérifié par SecurityConfig.
     *
     * @throws RessourceIntrouvableException facture inexistante (404)
     * @throws FactureDejaPayeeException     facture déjà payée (409)
     */
    public Facture payer(Long id, ModePaiement mode) {
        Facture facture = repository.findById(id)
                .orElseThrow(() -> new RessourceIntrouvableException("Facture " + id + " introuvable"));
        if (facture.estPayee()) {
            throw new FactureDejaPayeeException("La facture " + id + " est déjà payée");
        }
        facture.payer(mode);
        // Si quelqu'un a payé la même facture entre findById et ici, la colonne "version" a changé :
        // saveAndFlush lève OptimisticLockingFailureException, traduite en 409 par GestionErreurs.
        return repository.saveAndFlush(facture);
    }

    /** Factures d'un patient, filtrées par statut si statut n'est pas null. */
    private List<Facture> listerDuPatient(UUID patientId, StatutFacture statut) {
        return statut == null
                ? repository.findByPatientId(patientId, PLUS_RECENTES_D_ABORD)
                : repository.findByPatientIdAndStatut(patientId, statut, PLUS_RECENTES_D_ABORD);
    }
}
