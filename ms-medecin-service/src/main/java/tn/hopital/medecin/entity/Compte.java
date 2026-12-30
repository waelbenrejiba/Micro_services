package tn.hopital.medecin.entity;
import jakarta.persistence.*;
@Entity
public class Compte {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
  @Column(unique=true,nullable=false) public String email;
  public String motDePasse, role;
  public Long medecinId;
  public String patientId;
}
