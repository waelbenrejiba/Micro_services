package tn.hopital.medecin.entity;
import jakarta.persistence.*;
import java.util.*;
@Entity
public class Medecin {
  @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
  public String nom, specialite;
  @ElementCollection @com.fasterxml.jackson.annotation.JsonIgnore
  public List<Disponibilite> disponibilites = new ArrayList<>();
}
