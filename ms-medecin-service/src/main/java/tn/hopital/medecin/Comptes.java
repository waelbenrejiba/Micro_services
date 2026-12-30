package tn.hopital.medecin;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import tn.hopital.medecin.entity.Compte;
import tn.hopital.medecin.repository.CompteRepo;

/** Crée les comptes du personnel à partir des variables d'environnement. */
@Component
public class Comptes implements CommandLineRunner {
  private final CompteRepo repo; private final PasswordEncoder hash; private final Environment env;
  Comptes(CompteRepo r, PasswordEncoder h, Environment e){ repo=r; hash=h; env=e; }
  public void run(String... args){
    for(String role: new String[]{"ADMIN","COMPTABLE","RECEPTIONNISTE"}){
      String email=env.getProperty(role+"_EMAIL",""), mdp=env.getProperty(role+"_PASSWORD","");
      if(email.isBlank()||mdp.length()<12||repo.findByEmail(email.toLowerCase()).isPresent()) continue;
      var c=new Compte(); c.email=email.toLowerCase(); c.motDePasse=hash.encode(mdp); c.role=role; repo.save(c);
    }
  }
}
