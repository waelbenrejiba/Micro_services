package tn.hopital.medecin.controller;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tn.hopital.medecin.repository.MedecinRepo;
import tn.hopital.medecin.entity.Medecin;
import tn.hopital.medecin.entity.Disponibilite;
import java.util.*;
@RestController @RequestMapping("/medecins") @Validated
public class MedecinController {
  private final MedecinRepo repo;
  MedecinController(MedecinRepo r){ repo=r; }

  @GetMapping public List<Medecin> liste(@RequestParam(required=false) String specialite){
    return specialite==null||specialite.isBlank() ? repo.findAll() : repo.findBySpecialiteIgnoreCase(specialite);
  }
  @GetMapping("/{id}") public Medecin un(@PathVariable Long id){
    return repo.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"Médecin introuvable"));
  }
  @GetMapping("/{id}/disponibilites") public List<Disponibilite> dispos(@PathVariable Long id){ return un(id).disponibilites; }

  @PutMapping("/{id}/disponibilites")
  public List<Disponibilite> modifier(@PathVariable Long id, @RequestBody List<@Valid Disponibilite> d, @AuthenticationPrincipal Jwt jwt){
    Number moi=jwt.getClaim("medecinId");
    if(moi==null||moi.longValue()!=id) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Vous ne pouvez modifier que vos disponibilités");
    var m=un(id); m.disponibilites=new ArrayList<>(d);
    return repo.save(m).disponibilites;
  }
}
