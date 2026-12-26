package com.hopital.rendezvous.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

@FeignClient(name = "ms-patient-service")
public interface PatientClient {

    /** Le "/" final est nécessaire : sans lui, Django répond par une redirection. */
    @GetMapping("/api/patients/{id}/")
    PatientDto trouver(@PathVariable("id") UUID id);
}
