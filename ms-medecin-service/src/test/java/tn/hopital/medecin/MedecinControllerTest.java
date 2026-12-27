package tn.hopital.medecin;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.web.servlet.MockMvc;
import tn.hopital.medecin.entity.Medecin;
import tn.hopital.medecin.repository.MedecinRepo;

import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Droits de POST /medecins et de PUT /medecins/{id}/disponibilites, avec de vrais jetons signés par le service. */
@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:medecin_test",
    "eureka.client.enabled=false"
})
@AutoConfigureMockMvc
class MedecinControllerTest {

  static final String NOUVEAU = "{\"nom\":\"Dr Trabelsi\",\"specialite\":\"Cardiologie\"}";
  static final String DISPOS = "[{\"jour\":\"LUNDI\",\"creneau\":\"08:00-12:00\"}]";

  @Autowired MockMvc mvc;
  @Autowired JwtEncoder encodeur;
  @Autowired MedecinRepo repo;

  @Test void adminCreeUnMedecin201() throws Exception {
    mvc.perform(post("/medecins").header("Authorization", jeton("ADMIN", null))
            .contentType("application/json").content(NOUVEAU))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").isNumber())
        .andExpect(jsonPath("$.nom").value("Dr Trabelsi"))
        .andExpect(jsonPath("$.specialite").value("Cardiologie"));
  }

  @Test void medecinNePeutPasCreer403() throws Exception {
    long avant = repo.count();
    mvc.perform(post("/medecins").header("Authorization", jeton("MEDECIN", 1L))
            .contentType("application/json").content(NOUVEAU))
        .andExpect(status().isForbidden());
    org.assertj.core.api.Assertions.assertThat(repo.count()).isEqualTo(avant);
  }

  @Test void sansJeton401() throws Exception {
    mvc.perform(post("/medecins").contentType("application/json").content(NOUVEAU))
        .andExpect(status().isUnauthorized());
  }

  @Test void champManquant400() throws Exception {
    mvc.perform(post("/medecins").header("Authorization", jeton("ADMIN", null))
            .contentType("application/json").content("{\"nom\":\"Dr Sans Specialite\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test void adminModifieLesDisponibilitesDUnMedecin() throws Exception {
    long id = nouveauMedecin();
    mvc.perform(put("/medecins/" + id + "/disponibilites").header("Authorization", jeton("ADMIN", null))
            .contentType("application/json").content(DISPOS))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].creneau").value("08:00-12:00"));
  }

  @Test void medecinModifieSesDisponibilites() throws Exception {
    long id = nouveauMedecin();
    mvc.perform(put("/medecins/" + id + "/disponibilites").header("Authorization", jeton("MEDECIN", id))
            .contentType("application/json").content(DISPOS))
        .andExpect(status().isOk());
  }

  @Test void medecinNeModifiePasCellesDUnAutre403() throws Exception {
    long id = nouveauMedecin();
    mvc.perform(put("/medecins/" + id + "/disponibilites").header("Authorization", jeton("MEDECIN", id + 1000))
            .contentType("application/json").content(DISPOS))
        .andExpect(status().isForbidden());
  }

  private long nouveauMedecin() {
    var m = new Medecin(); m.nom = "Dr Test"; m.specialite = "Généraliste";
    return repo.save(m).id;
  }

  /** Même contenu que les jetons de /auth/login. */
  private String jeton(String role, Long medecinId) {
    var claims = JwtClaimsSet.builder().subject("test@hopital.tn").claim("role", role)
        .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(600));
    if (medecinId != null) claims.claim("medecinId", medecinId);
    return "Bearer " + encodeur.encode(JwtEncoderParameters.from(
        JwsHeader.with(MacAlgorithm.HS256).build(), claims.build())).getTokenValue();
  }
}
