package tn.hopital.medecin;
public interface CompteRepo extends org.springframework.data.jpa.repository.JpaRepository<Compte,Long> {
  java.util.Optional<Compte> findByEmail(String email);
}
