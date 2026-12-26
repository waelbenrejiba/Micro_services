package tn.hopital.medecin.repository;
import tn.hopital.medecin.entity.Medecin;
public interface MedecinRepo extends org.springframework.data.jpa.repository.JpaRepository<Medecin,Long> {
  java.util.List<Medecin> findBySpecialiteIgnoreCase(String specialite);
}
