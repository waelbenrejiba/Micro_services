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

    public boolean estPatient() {
        return patientId != null;
    }
}
