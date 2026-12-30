package com.hopital.rendezvous.service;

import com.hopital.rendezvous.client.ServicesDistants;
import com.hopital.rendezvous.dto.RendezVousRequest;
import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.entity.StatutRendezVous;
import com.hopital.rendezvous.exception.ConflitRendezVousException;
import com.hopital.rendezvous.exception.RessourceIntrouvableException;
import com.hopital.rendezvous.repository.RendezVousRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Pas de @Transactional ici, volontairement : chaque appel au repository a sa
 * propre transaction, et aucune connexion à la base ne reste bloquée pendant
 * les appels HTTP vers les autres services.
 */
@Service
public class RendezVousService {

    private final RendezVousRepository repository;
    private final ServicesDistants servicesDistants;

    public RendezVousService(RendezVousRepository repository, ServicesDistants servicesDistants) {
        this.repository = repository;
        this.servicesDistants = servicesDistants;
    }

    public RendezVous creer(RendezVousRequest demande) {
        servicesDistants.trouverPatient(demande.patientId());
        verifierCreneau(demande, null);
        RendezVous rdv = new RendezVous(demande.patientId(), demande.medecinId(), demande.dateHeure());
        rdv.setMotif(demande.motif());
        return repository.saveAndFlush(rdv);
    }

    public RendezVous trouver(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new RessourceIntrouvableException("Rendez-vous " + id + " introuvable"));
    }

    public List<RendezVous> lister(UUID patientId, Long medecinId) {
        if (patientId != null && medecinId != null) {
            return repository.findByPatientIdAndMedecinIdOrderByDateHeure(patientId, medecinId);
        }
        if (patientId != null) {
            return repository.findByPatientIdOrderByDateHeure(patientId);
        }
        if (medecinId != null) {
            return repository.findByMedecinIdOrderByDateHeure(medecinId);
        }
        return repository.findAllByOrderByDateHeure();
    }

    /** Reporter un rendez-vous (nouvelle date) ou changer de médecin. */
    public RendezVous modifier(Long id, RendezVousRequest demande) {
        RendezVous rdv = trouver(id);
        if (rdv.estAnnule()) {
            throw new ConflitRendezVousException("Un rendez-vous annulé ne peut plus être modifié");
        }
        if (!rdv.getPatientId().equals(demande.patientId())) {
            servicesDistants.trouverPatient(demande.patientId());
        }
        verifierCreneau(demande, id);
        rdv.modifier(demande.patientId(), demande.medecinId(), demande.dateHeure());
        if (demande.motif() != null) { // un report sans motif garde l'ancien
            rdv.setMotif(demande.motif());
        }
        return repository.saveAndFlush(rdv);
    }

    /** Annuler libère le créneau mais garde la trace du rendez-vous. */
    public void annuler(Long id) {
        RendezVous rdv = trouver(id);
        if (!rdv.estAnnule()) {
            rdv.annuler();
            repository.saveAndFlush(rdv);
        }
    }

    /** @param idIgnore rendez-vous en cours de modification, qui n'est pas en conflit avec lui-même */
    private void verifierCreneau(RendezVousRequest demande, Long idIgnore) {
        boolean disponible = servicesDistants.disponibilitesMedecin(demande.medecinId()).stream()
                .anyMatch(creneau -> creneau.accepte(demande.dateHeure()));
        if (!disponible) {
            throw new ConflitRendezVousException("Le médecin n'est pas disponible à cette date et heure");
        }
        if (existeAutre(repository.findByMedecinIdAndDateHeureAndStatut(
                demande.medecinId(), demande.dateHeure(), StatutRendezVous.CONFIRME), idIgnore)) {
            throw new ConflitRendezVousException("Ce créneau est déjà réservé");
        }
        if (existeAutre(repository.findByPatientIdAndDateHeureAndStatut(
                demande.patientId(), demande.dateHeure(), StatutRendezVous.CONFIRME), idIgnore)) {
            throw new ConflitRendezVousException("Le patient a déjà un rendez-vous à cette date et heure");
        }
    }

    private static boolean existeAutre(List<RendezVous> trouves, Long idIgnore) {
        return trouves.stream().anyMatch(rdv -> !rdv.getId().equals(idIgnore));
    }
}
