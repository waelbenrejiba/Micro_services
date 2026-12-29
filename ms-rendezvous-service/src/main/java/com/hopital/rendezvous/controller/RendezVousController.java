package com.hopital.rendezvous.controller;

import com.hopital.rendezvous.dto.RendezVousRequest;
import com.hopital.rendezvous.dto.RendezVousResponse;
import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.exception.AccesInterditException;
import com.hopital.rendezvous.exception.RessourceIntrouvableException;
import com.hopital.rendezvous.security.AccesPatient;
import com.hopital.rendezvous.service.RendezVousService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/rendezvous")
@Tag(name = "Rendez-vous")
public class RendezVousController {

    private final RendezVousService service;
    private final AccesPatient acces;

    public RendezVousController(RendezVousService service, AccesPatient acces) {
        this.service = service;
        this.acces = acces;
    }

    @PostMapping
    @Operation(summary = "Prendre un rendez-vous")
    public ResponseEntity<RendezVousResponse> creer(@Valid @RequestBody RendezVousRequest demande) {
        verifierPatientDuCorps(demande);
        RendezVousResponse rdv = RendezVousResponse.depuis(service.creer(demande));
        return ResponseEntity.created(URI.create("/rendezvous/" + rdv.id())).body(rdv);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Consulter un rendez-vous")
    public RendezVousResponse trouver(@PathVariable("id") Long id) {
        return RendezVousResponse.depuis(trouverAutorise(id));
    }

    @GetMapping
    @Operation(summary = "Lister les rendez-vous, filtrés par patient et/ou médecin")
    public List<RendezVousResponse> lister(
            @RequestParam(name = "patientId", required = false) UUID patientId,
            @RequestParam(name = "medecinId", required = false) Long medecinId) {
        UUID moi = acces.patientConnecte();
        if (moi != null) { // un patient ne voit que ses rendez-vous
            if (patientId != null && !patientId.equals(moi)) {
                throw new AccesInterditException("Vous ne pouvez voir que vos rendez-vous");
            }
            patientId = moi;
        }
        Long medecin = acces.medecinConnecte();
        if (medecin != null) {
            if (medecinId != null && !medecinId.equals(medecin)) {
                throw new AccesInterditException("Vous ne pouvez voir que vos rendez-vous");
            }
            medecinId = medecin;
        }
        return service.lister(patientId, medecinId).stream().map(RendezVousResponse::depuis).toList();
    }

    @PutMapping("/{id}")
    @Operation(summary = "Reporter ou modifier un rendez-vous")
    public RendezVousResponse modifier(@PathVariable("id") Long id,
                                       @Valid @RequestBody RendezVousRequest demande) {
        trouverAutorise(id);
        verifierPatientDuCorps(demande);
        return RendezVousResponse.depuis(service.modifier(id, demande));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Annuler un rendez-vous (statut ANNULE, le créneau est libéré)")
    public void annuler(@PathVariable("id") Long id) {
        trouverAutorise(id);
        service.annuler(id);
    }

    /** Pour un patient, le rendez-vous d'un autre est "introuvable" : on ne révèle pas qu'il existe. */
    private RendezVous trouverAutorise(Long id) {
        RendezVous rdv = service.trouver(id);
        UUID moi = acces.patientConnecte();
        if (moi != null && !moi.equals(rdv.getPatientId())) {
            throw new RessourceIntrouvableException("Rendez-vous " + id + " introuvable");
        }
        Long medecin = acces.medecinConnecte();
        if (medecin != null && !medecin.equals(rdv.getMedecinId())) {
            throw new RessourceIntrouvableException("Rendez-vous " + id + " introuvable");
        }
        return rdv;
    }

    /** Un patient ne prend ou ne déplace un rendez-vous que pour lui-même. */
    private void verifierPatientDuCorps(RendezVousRequest demande) {
        Long medecin = acces.medecinConnecte();
        if (medecin != null && !medecin.equals(demande.medecinId())) {
            throw new AccesInterditException("Vous ne pouvez gérer que vos propres rendez-vous");
        }
        UUID moi = acces.patientConnecte();
        if (moi != null && !moi.equals(demande.patientId())) {
            throw new AccesInterditException("Vous ne pouvez gérer que vos propres rendez-vous");
        }
    }
}
