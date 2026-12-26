package tn.hopital.medecin.repository;
import tn.hopital.medecin.entity.Compte;
public interface CompteRepo extends org.springframework.data.jpa.repository.JpaRepository<Compte,Long> {
  java.util.Optional<Compte> findByEmail(String email);
}
