package com.hopital.rendezvous.client;

import com.hopital.rendezvous.exception.NonAuthentifieException;
import com.hopital.rendezvous.exception.RessourceIntrouvableException;
import com.hopital.rendezvous.exception.ServiceIndisponibleException;
import feign.FeignException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/**
 * Appels vers les autres microservices, protégés par retry + disjoncteur.
 * Resilience4j exécute Retry autour de CircuitBreaker : le repli est donc placé
 * sur Retry pour n'être appelé qu'après la dernière tentative.
 */
@Component
public class ServicesDistants {

    private static final Logger log = LoggerFactory.getLogger(ServicesDistants.class);

    private final PatientClient patientClient;
    private final MedecinClient medecinClient;

    public ServicesDistants(PatientClient patientClient, MedecinClient medecinClient) {
        this.patientClient = patientClient;
        this.medecinClient = medecinClient;
    }

    @Retry(name = "patient", fallbackMethod = "repliPatient")
    @CircuitBreaker(name = "patient")
    public PatientDto trouverPatient(UUID patientId) {
        return patientClient.trouver(patientId);
    }

    @Retry(name = "medecin", fallbackMethod = "repliMedecin")
    @CircuitBreaker(name = "medecin")
    public List<DisponibiliteDto> disponibilitesMedecin(Long medecinId) {
        return medecinClient.disponibilites(medecinId);
    }

    // --- Replis : Resilience4j choisit la méthode au type d'exception le plus précis ---

    private PatientDto repliPatient(UUID patientId, FeignException.NotFound erreur) {
        throw new RessourceIntrouvableException("Patient " + patientId + " introuvable");
    }

    private PatientDto repliPatient(UUID patientId, FeignException.Unauthorized erreur) {
        throw new NonAuthentifieException("Jeton de connexion absent ou expiré, reconnectez-vous");
    }

    private PatientDto repliPatient(UUID patientId, Throwable erreur) {
        log.warn("ms-patient-service indisponible : {}", erreur.toString());
        throw new ServiceIndisponibleException(
                "Le service patient est momentanément indisponible, réessayez dans quelques instants");
    }

    private List<DisponibiliteDto> repliMedecin(Long medecinId, FeignException.NotFound erreur) {
        throw new RessourceIntrouvableException("Médecin " + medecinId + " introuvable");
    }

    private List<DisponibiliteDto> repliMedecin(Long medecinId, FeignException.Unauthorized erreur) {
        throw new NonAuthentifieException("Jeton de connexion absent ou expiré, reconnectez-vous");
    }

    private List<DisponibiliteDto> repliMedecin(Long medecinId, Throwable erreur) {
        log.warn("ms-medecin-service indisponible : {}", erreur.toString());
        throw new ServiceIndisponibleException(
                "Le service médecin est momentanément indisponible, réessayez dans quelques instants");
    }
}
