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
      @Size(min=8,max=72) @NotNull String motDePasse, @NotBlank String code) {}
  record Login(@NotBlank String email, @NotBlank String motDePasse) {}
  record Session(String token, String role, Long medecinId, String patientId) {}
  record InscriptionPatient(@Email @NotBlank String email, @NotNull @Size(min=8,max=72) String motDePasse,
      @NotBlank String nom, @NotBlank String prenom, @NotBlank String date_naissance, @NotBlank String telephone, String assurance) {}
  private record Essais(int n, Instant depuis) {}
  private final java.util.Map<String,Essais> echecs = new java.util.concurrent.ConcurrentHashMap<>();
  @Value("${patient.url}") String patientUrl;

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

  @PostMapping("/register/patient") @ResponseStatus(HttpStatus.CREATED)
  public void patient(@Valid @RequestBody InscriptionPatient r){
    var email=r.email().toLowerCase();
    if(comptes.findByEmail(email).isPresent()) throw new ResponseStatusException(HttpStatus.CONFLICT,"Email déjà utilisé");
    var corps=new java.util.HashMap<String,Object>();
    corps.put("nom",r.nom()); corps.put("prenom",r.prenom()); corps.put("date_naissance",r.date_naissance());
    corps.put("telephone",r.telephone()); corps.put("assurance",r.assurance()==null?"":r.assurance());
    var http=new org.springframework.http.client.SimpleClientHttpRequestFactory();
    http.setConnectTimeout(2000); http.setReadTimeout(3000);
    java.util.Map<?,?> cree;
    try {
      cree=org.springframework.web.client.RestClient.builder().requestFactory(http).build().post().uri(patientUrl+"/api/patients/")
        .header("Authorization","Bearer "+signer("ms-medecin-service","SERVICE",null,null,60))
        .contentType(org.springframework.http.MediaType.APPLICATION_JSON).body(corps).retrieve().body(java.util.Map.class);
    } catch(org.springframework.web.client.HttpClientErrorException.BadRequest e){ throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Données patient invalides"); }
    catch(org.springframework.web.client.RestClientException e){ throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Service patient indisponible"); }
    var c=new Compte(); c.email=email; c.motDePasse=hash.encode(r.motDePasse()); c.role="PATIENT"; c.patientId=String.valueOf(cree.get("id"));
    comptes.save(c);
  }

  private String signer(String sujet, String role, Long medecinId, String patientId, long duree){
    var claims=JwtClaimsSet.builder().subject(sujet).claim("role",role).issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(duree));
    if(medecinId!=null) claims.claim("medecinId",medecinId);
    if(patientId!=null) claims.claim("patientId",patientId);
    return jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),claims.build())).getTokenValue();
  }

  @PostMapping("/login")
  public Session login(@Valid @RequestBody Login r){
    var email=r.email().toLowerCase();
    var e=echecs.get(email);
    if(e!=null && e.depuis().isBefore(Instant.now().minusSeconds(300))){ echecs.remove(email); e=null; }
    if(e!=null && e.n()>=5) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Trop d'essais, réessayez plus tard");
    var c=comptes.findByEmail(email).filter(x->hash.matches(r.motDePasse(),x.motDePasse)).orElse(null);
    if(c==null){
      echecs.merge(email,new Essais(1,Instant.now()),(x,y)->new Essais(x.n()+1,x.depuis()));
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Email ou mot de passe incorrect");
    }
    echecs.remove(email);
    return new Session(signer(c.email,c.role,c.medecinId,c.patientId,3600),c.role,c.medecinId,c.patientId);
  }
}
