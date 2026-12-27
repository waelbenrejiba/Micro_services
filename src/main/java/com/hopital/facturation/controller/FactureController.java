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

/** Pas de POST : une facture naît uniquement d'un événement Kafka "consultation-terminee". */
@RestController
@RequestMapping("/factures")
@Tag(name = "Factures")
public class FactureController {

    private final FactureService service;

    public FactureController(FactureService service) {
        this.service = service;
    }

    @GetMapping("/{id}")
    @Operation(summary = "Consulter une facture")
    public FactureResponse trouver(@PathVariable("id") Long id, @AuthenticationPrincipal Jwt jwt) {
        return FactureResponse.depuis(service.trouver(id, Utilisateur.depuis(jwt)));
    }

    @GetMapping
    @Operation(summary = "Lister les factures, plus récentes d'abord, filtre optionnel par statut")
    public List<FactureResponse> lister(@RequestParam(name = "statut", required = false) StatutFacture statut,
                                        @AuthenticationPrincipal Jwt jwt) {
        return service.lister(statut, Utilisateur.depuis(jwt)).stream().map(FactureResponse::depuis).toList();
    }

    @GetMapping("/patient/{patientId}")
    @Operation(summary = "Factures d'un patient")
    public List<FactureResponse> parPatient(@PathVariable("patientId") UUID patientId,
                                            @AuthenticationPrincipal Jwt jwt) {
        return service.listerParPatient(patientId, Utilisateur.depuis(jwt)).stream()
                .map(FactureResponse::depuis).toList();
    }

    @PutMapping("/{id}/paiement")
    @Operation(summary = "Enregistrer le paiement (comptable ou admin)")
    public FactureResponse payer(@PathVariable("id") Long id,
                                 @RequestBody(required = false) PaiementRequest paiement) {
        return FactureResponse.depuis(service.payer(id, paiement == null ? null : paiement.modePaiement()));
    }
}
