package tn.hopital.medecin;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import tn.hopital.medecin.entity.Compte;
import tn.hopital.medecin.repository.CompteRepo;
// Crée au démarrage les comptes COMPTABLE et ADMIN donnés par variables d'environnement.
// Sans variables : aucun compte. Un compte déjà présent n'est pas modifié. Connexion : POST /auth/login
@Component
public class ComptesInitiaux implements ApplicationRunner {
  private final CompteRepo comptes; private final PasswordEncoder hash;
  @Value("${comptes.comptable.email:}") String comptableEmail;
  @Value("${comptes.comptable.mot-de-passe:}") String comptableMdp;
  @Value("${comptes.admin.email:}") String adminEmail;
  @Value("${comptes.admin.mot-de-passe:}") String adminMdp;
  ComptesInitiaux(CompteRepo c, PasswordEncoder h){ comptes=c; hash=h; }

  @Override public void run(ApplicationArguments args){
    creer(comptableEmail, comptableMdp, "COMPTABLE");
    creer(adminEmail, adminMdp, "ADMIN");
  }

  private void creer(String email, String mdp, String role){
    if(email.isBlank()||mdp.isBlank()) return;
    email=email.toLowerCase();
    if(comptes.findByEmail(email).isPresent()) return;
    var c=new Compte(); c.email=email; c.motDePasse=hash.encode(mdp); c.role=role;
    comptes.save(c);
    System.out.println("Compte "+role+" créé : "+email);
  }
}
