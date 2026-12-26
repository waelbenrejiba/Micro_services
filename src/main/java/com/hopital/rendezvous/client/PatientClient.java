package com.hopital.rendezvous.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

import java.util.UUID;

/** Les "/" en fin d'adresse sont nécessaires : sans eux, Django répond par une redirection. */
@FeignClient(name = "ms-patient-service")
public interface PatientClient {

    @GetMapping("/api/patients/{id}/")
    PatientDto trouver(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String jeton,
                       @PathVariable("id") UUID id);

    @PostMapping("/api/auth/token/")
    ComptePatient.Jeton connecter(@RequestBody ComptePatient.Identifiants identifiants);
}
