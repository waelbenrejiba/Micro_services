package com.hopital.rendezvous.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.List;

@FeignClient(name = "ms-medecin-service")
public interface MedecinClient {

    @GetMapping("/medecins/{id}/disponibilites")
    List<DisponibiliteDto> disponibilites(@PathVariable("id") Long id);
}
