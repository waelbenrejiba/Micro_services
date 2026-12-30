package com.hopital.facturation.entity;

/** Cycle de vie d'une facture : NON_PAYEE à la création, PAYEE après le paiement (sans retour arrière). */
public enum StatutFacture {
    /** Émise, en attente de paiement. */
    NON_PAYEE,
    /** Réglée : la facture ne peut plus être payée une seconde fois (409). */
    PAYEE
}
