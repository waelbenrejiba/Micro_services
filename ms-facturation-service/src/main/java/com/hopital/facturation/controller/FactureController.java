package com.hopital.facturation.controller;

import com.hopital.facturation.dto.FactureResponse;
import com.hopital.facturation.dto.PaiementRequest;
import com.hopital.facturation.entity.StatutFacture;
import com.hopital.facturation.security.Utilisateur;
import com.hopital.facturation.service.FactureService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * API REST des factures, appelée via l'api-gateway (route /factures/**).
 *
 * <p>Pas de POST : une facture naît uniquement d'un événement Kafka "consultation-terminee".
 *
 * <p>Les droits par rôle sont posés dans {@link com.hopital.facturation.security.SecurityConfig}
 * (lecture : COMPTABLE, ADMIN, PATIENT ; paiement : COMPTABLE, ADMIN). Le filtrage
 * "un patient ne voit que ses factures" est fait dans {@link FactureService}.
 *
 * <p>Le contrôleur ne contient aucune règle métier : il lit la requête, construit
 * l'{@link Utilisateur} à partir du jeton, appelle le service et convertit le résultat en DTO.
 */
@RestController
@RequestMapping("/factures")
@Tag(name = "Factures")
public class FactureController {

    private final FactureService service;

    public FactureController(FactureService service) {
        this.service = service;
    }

    /**
     * GET /factures/{id} : une facture.
     * 404 si elle n'existe pas, ou si un patient demande celle d'un autre patient.
     */
    @GetMapping("/{id}")
    @Operation(summary = "Consulter une facture")
    public FactureResponse trouver(@PathVariable("id") Long id, @AuthenticationPrincipal Jwt jwt) {
        return FactureResponse.depuis(service.trouver(id, Utilisateur.depuis(jwt)));
    }

    /**
     * GET /factures[?statut=NON_PAYEE|PAYEE] : toutes les factures pour le comptable et l'admin,
     * seulement les siennes pour un patient. Statut inconnu : 400.
     */
    @GetMapping
    @Operation(summary = "Lister les factures, plus récentes d'abord, filtre optionnel par statut")
    public List<FactureResponse> lister(@RequestParam(name = "statut", required = false) StatutFacture statut,
                                        @AuthenticationPrincipal Jwt jwt) {
        return service.lister(statut, Utilisateur.depuis(jwt)).stream().map(FactureResponse::depuis).toList();
    }

    /**
     * GET /factures/patient/{patientId} : factures d'un patient donné.
     * 403 si un patient demande les factures d'un autre ; identifiant non UUID : 400.
     */
    @GetMapping("/patient/{patientId}")
    @Operation(summary = "Factures d'un patient")
    public List<FactureResponse> parPatient(@PathVariable("patientId") UUID patientId,
                                            @AuthenticationPrincipal Jwt jwt) {
        return service.listerParPatient(patientId, Utilisateur.depuis(jwt)).stream()
                .map(FactureResponse::depuis).toList();
    }

    /**
     * PUT /factures/{id}/paiement : passe la facture à PAYEE (COMPTABLE ou ADMIN seulement).
     * Corps facultatif {"modePaiement": "ESPECES"} ; sans corps, le mode reste vide.
     * 404 si la facture n'existe pas, 409 si elle est déjà payée ou payée au même instant
     * par quelqu'un d'autre (verrou optimiste).
     */
    @PutMapping("/{id}/paiement")
    @Operation(summary = "Enregistrer le paiement (comptable ou admin)")
    public FactureResponse payer(@PathVariable("id") Long id,
                                 @RequestBody(required = false) PaiementRequest paiement) {
        return FactureResponse.depuis(service.payer(id, paiement == null ? null : paiement.modePaiement()));
    }
}
