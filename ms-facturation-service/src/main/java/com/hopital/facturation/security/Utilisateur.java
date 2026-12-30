package com.hopital.facturation.security;

import com.hopital.facturation.exception.AccesInterditException;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.UUID;

/**
 * Qui fait la demande, d'après son jeton.
 *
 * @param patientId rempli seulement pour un patient : il ne voit que les factures de ce patient
 */
public record Utilisateur(UUID patientId) {

    /**
     * Lit les claims "role" et "patientId" du jeton déjà vérifié par Spring Security.
     *
     * @throws AccesInterditException (403) jeton PATIENT sans patientId, ou patientId qui n'est pas un UUID
     */
    public static Utilisateur depuis(Jwt jwt) {
        if (!"PATIENT".equals(jwt.getClaimAsString("role"))) {
            return new Utilisateur(null); // COMPTABLE ou ADMIN : la sécurité a déjà vérifié le rôle
        }
        try {
            return new Utilisateur(UUID.fromString(jwt.getClaimAsString("patientId")));
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new AccesInterditException("Jeton patient sans patientId valide");
        }
    }

    /** Vrai pour un patient : ses lectures doivent être limitées à ses propres factures. */
    public boolean estPatient() {
        return patientId != null;
    }
}
