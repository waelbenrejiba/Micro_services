package tn.hopital.medecin;
import jakarta.persistence.Embeddable;
import jakarta.validation.constraints.NotBlank;
@Embeddable
public record Disponibilite(@NotBlank String jour, @NotBlank String creneau) {}
