package com.hopital.facturation.entity;

/**
 * Moyens de paiement acceptés au guichet. Stocké en texte dans la base (@Enumerated STRING) :
 * on peut ajouter une valeur sans décaler celles déjà enregistrées.
 */
public enum ModePaiement {
    ESPECES,
    CARTE,
    CHEQUE,
    VIREMENT
}
