package com.hopital.facturation.dto;

import com.hopital.facturation.entity.ModePaiement;

/** Corps optionnel de PUT /factures/{id}/paiement. Valeur inconnue : 400. */
public record PaiementRequest(ModePaiement modePaiement) {
}
