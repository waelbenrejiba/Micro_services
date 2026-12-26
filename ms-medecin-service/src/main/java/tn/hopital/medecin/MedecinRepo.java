package tn.hopital.medecin;
public interface MedecinRepo extends org.springframework.data.jpa.repository.JpaRepository<Medecin,Long> {
  java.util.List<Medecin> findBySpecialiteIgnoreCase(String specialite);
}
