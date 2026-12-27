package com.hopital.rendezvous.security;

import com.hopital.rendezvous.exception.AccesInterditException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Identifie un patient connecté (claim role = PATIENT, claim patientId).
 * Médecin, réception, administrateur et profil demo sans jeton : pas de restriction.
 */
@Component
public class AccesPatient {

    /** @return le patientId du jeton, ou null si l'utilisateur n'est pas un patient */
    public UUID patientConnecte() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (!(auth instanceof JwtAuthenticationToken jeton)
                || !"PATIENT".equals(jeton.getToken().getClaimAsString("role"))) {
            return null;
        }
        try {
            return UUID.fromString(jeton.getToken().getClaimAsString("patientId"));
        } catch (RuntimeException e) { // claim absent ou qui n'est pas un UUID
            throw new AccesInterditException("Jeton patient sans patientId valide");
        }
    }
}
