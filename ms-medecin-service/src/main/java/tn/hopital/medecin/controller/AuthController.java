package tn.hopital.medecin.controller;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tn.hopital.medecin.repository.CompteRepo;
import tn.hopital.medecin.repository.MedecinRepo;
import tn.hopital.medecin.entity.Compte;
import tn.hopital.medecin.entity.Medecin;
import java.time.Instant;
@RestController @RequestMapping("/auth")
public class AuthController {
  record InscriptionMedecin(@NotBlank String nom, @NotBlank String specialite, @Email @NotBlank String email,
      @Size(min=8) @NotNull String motDePasse, @NotBlank String code) {}
  record Login(@NotBlank String email, @NotBlank String motDePasse) {}
  record Session(String token, String role, Long medecinId) {}

  private final CompteRepo comptes; private final MedecinRepo medecins;
  private final PasswordEncoder hash; private final JwtEncoder jwt;
  @Value("${medecin.code}") String codeMedecin;
  AuthController(CompteRepo c, MedecinRepo m, PasswordEncoder h, JwtEncoder j){ comptes=c; medecins=m; hash=h; jwt=j; }

  @PostMapping("/register/medecin") @ResponseStatus(HttpStatus.CREATED) @Transactional
  public void medecin(@Valid @RequestBody InscriptionMedecin r){
    if(!codeMedecin.equals(r.code())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Code médecin incorrect");
    var m=new Medecin(); m.nom=r.nom(); m.specialite=r.specialite();
    creer(r.email(), r.motDePasse(), "MEDECIN", medecins.save(m).id);
  }

  private void creer(String email, String mdp, String role, Long medecinId){
    email=email.toLowerCase();
    if(comptes.findByEmail(email).isPresent()) throw new ResponseStatusException(HttpStatus.CONFLICT,"Email déjà utilisé");
    var c=new Compte(); c.email=email; c.motDePasse=hash.encode(mdp); c.role=role; c.medecinId=medecinId;
    comptes.save(c);
  }

  @PostMapping("/login")
  public Session login(@Valid @RequestBody Login r){
    var c=comptes.findByEmail(r.email().toLowerCase())
      .filter(x->hash.matches(r.motDePasse(),x.motDePasse))
      .orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Email ou mot de passe incorrect"));
    var claims=JwtClaimsSet.builder().subject(c.email).claim("role",c.role)
      .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600));
    if(c.medecinId!=null) claims.claim("medecinId",c.medecinId);
    var token=jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),claims.build())).getTokenValue();
    return new Session(token,c.role,c.medecinId);
  }
}
