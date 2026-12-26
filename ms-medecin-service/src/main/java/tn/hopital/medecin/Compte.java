package tn.hopital.medecin;
import jakarta.persistence.*;
@Entity
public class Compte {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
  @Column(unique=true,nullable=false) public String email;
  public String motDePasse, role;
  public Long medecinId;
}
