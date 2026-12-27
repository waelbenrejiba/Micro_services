package com.hopital.rendezvous.client;

import java.util.UUID;

/** On ne lit que l'id : ce service vérifie seulement que le patient existe. */
public record PatientDto(UUID id) {
}
