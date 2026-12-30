package com.hopital.rendezvous;

import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.repository.RendezVousRepository;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Teste l'API complète : base H2, vrais appels OpenFeign vers un petit serveur
 * HTTP qui joue ms-patient-service et ms-medecin-service, vrai disjoncteur.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:rendezvous_db;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "eureka.client.enabled=false",
        "patient.compte.utilisateur=rendezvous",
        "patient.compte.mot-de-passe=test",
        "security.jwt.secret=" + RendezVousApiTest.SECRET
})
@AutoConfigureMockMvc
class RendezVousApiTest {

    private static final LocalDate DEMAIN = LocalDate.now().plusDays(1);
    private static final LocalDateTime NEUF_HEURES = DEMAIN.atTime(9, 0);
    private static final LocalDateTime DIX_HEURES = DEMAIN.atTime(10, 0);

    /** Ce médecin exige un jeton, comme le vrai ms-medecin-service. */
    private static final int MEDECIN_SECURISE = 5;

    static final String SECRET = "cle-de-test-rendezvous-de-32-caracteres";
    private static final String AUTH = "Authorization";
    /** Jeton de la réception (ms-patient-service) : tous les droits sur les rendez-vous. */
    private static final String RECEPTION = jeton(Map.of("user_id", 1, "role", "RECEPTIONNISTE"));
    /** Seul jeton accepté par le faux service médecin pour MEDECIN_SECURISE. */
    private static final String MEDECIN_ACCEPTE = jeton(Map.of("role", "MEDECIN", "medecinId", MEDECIN_SECURISE));

    /** Numéro du seul jeton accepté par le faux service patient. */
    private static final AtomicInteger jetonPatient = new AtomicInteger(1);
    private static final AtomicInteger appelsMedecin = new AtomicInteger();
    private static volatile boolean medecinEnPanne;
    private static final HttpServer autresServices = demarrerAutresServices();

    @Autowired MockMvc mvc;
    @Autowired RendezVousRepository repository;
    @Autowired CircuitBreakerRegistry disjoncteurs;

    @DynamicPropertySource
    static void adresses(DynamicPropertyRegistry registre) {
        String url = "http://localhost:" + autresServices.getAddress().getPort();
        registre.add("spring.cloud.openfeign.client.config.ms-patient-service.url", () -> url);
        registre.add("spring.cloud.openfeign.client.config.ms-medecin-service.url", () -> url);
    }

    @BeforeEach
    void remettreAZero() {
        repository.deleteAll();
        disjoncteurs.getAllCircuitBreakers().forEach(CircuitBreaker::reset);
        medecinEnPanne = false;
        appelsMedecin.set(0);
    }

    @AfterAll
    static void arreter() {
        autresServices.stop(0);
    }

    @Test
    void creerPuisConsulter() throws Exception {
        creer(1, 1, NEUF_HEURES)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.statut").value("CONFIRME"));

        mvc.perform(get("/rendezvous/{id}", dernierId()).header(AUTH, RECEPTION))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientId").value(patient(1).toString()));
        mvc.perform(get("/rendezvous").param("patientId", patient(1).toString()).header(AUTH, RECEPTION))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/rendezvous").param("patientId", patient(2).toString()).header(AUTH, RECEPTION))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void refuserUnCreneauDejaPris() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        creer(2, 1, NEUF_HEURES).andExpect(status().isConflict());
    }

    @Test
    void refuserUnPatientDejaOccupe() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        creer(1, 2, NEUF_HEURES).andExpect(status().isConflict());
    }

    @Test
    void refuserUnHoraireHorsDisponibilites() throws Exception {
        creer(1, 1, DEMAIN.atTime(3, 0)).andExpect(status().isConflict());
    }

    @Test
    void annulerLibereLeCreneau() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        long id = dernierId();

        mvc.perform(delete("/rendezvous/{id}", id).header(AUTH, RECEPTION)).andExpect(status().isNoContent());
        mvc.perform(get("/rendezvous/{id}", id).header(AUTH, RECEPTION)).andExpect(jsonPath("$.statut").value("ANNULE"));
        creer(2, 1, NEUF_HEURES).andExpect(status().isCreated());

        // un rendez-vous annulé ne se reporte plus
        reporter(id, 1, 1, DIX_HEURES).andExpect(status().isConflict());
    }

    @Test
    void reporter() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        reporter(dernierId(), 1, 1, DIX_HEURES)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dateHeure").value(DIX_HEURES + ":00"));
        creer(2, 1, NEUF_HEURES).andExpect(status().isCreated());
    }

    @Test
    void introuvables() throws Exception {
        creer(99, 1, NEUF_HEURES).andExpect(status().isNotFound());
        creer(1, 99, NEUF_HEURES).andExpect(status().isNotFound());
        mvc.perform(get("/rendezvous/999999").header(AUTH, RECEPTION)).andExpect(status().isNotFound());
    }

    @Test
    void transmettreLeJetonAuServiceMedecin() throws Exception {
        // jeton valide ici mais refusé par le service médecin : 401, et le disjoncteur ne doit pas
        // compter cela comme une panne
        for (int i = 0; i < 6; i++) {
            creer(1, MEDECIN_SECURISE, NEUF_HEURES).andExpect(status().isUnauthorized());
        }
        assertThat(disjoncteurs.circuitBreaker("medecin").getState())
                .isEqualTo(CircuitBreaker.State.CLOSED);

        mvc.perform(post("/rendezvous").header(AUTH, MEDECIN_ACCEPTE)
                        .contentType(MediaType.APPLICATION_JSON).content(json(1, MEDECIN_SECURISE, NEUF_HEURES)))
                .andExpect(status().isCreated());
    }

    @Test
    void renouvelerLeJetonDuServicePatientQuandIlExpire() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        jetonPatient.incrementAndGet(); // l'ancien jeton est maintenant refusé
        creer(2, 1, DIX_HEURES).andExpect(status().isCreated());
    }

    @Test
    void requeteInvalide() throws Exception {
        creer(1, 1, LocalDateTime.of(2020, 1, 1, 9, 0))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.champs.dateHeure").exists());
        mvc.perform(post("/rendezvous").header(AUTH, RECEPTION).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.champs.patientId").exists());
    }

    @Test
    void medecinEnPanneRepond503PuisOuvreLeCircuit() throws Exception {
        medecinEnPanne = true;
        for (int i = 0; i < 5; i++) {
            creer(1, 1, NEUF_HEURES).andExpect(status().isServiceUnavailable());
        }
        assertThat(disjoncteurs.circuitBreaker("medecin").getState())
                .isEqualTo(CircuitBreaker.State.OPEN);

        // circuit ouvert : 503 immédiat, sans appeler le service médecin
        int avant = appelsMedecin.get();
        creer(1, 1, NEUF_HEURES).andExpect(status().isServiceUnavailable());
        assertThat(appelsMedecin.get()).isEqualTo(avant);
    }

    @Test
    void laBaseRefuseUnDoublonSimultane() {
        repository.saveAndFlush(new RendezVous(patient(1), 1L, NEUF_HEURES));
        assertThatThrownBy(() -> repository.saveAndFlush(new RendezVous(patient(2), 1L, NEUF_HEURES)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // --- jetons et rôle PATIENT ---

    @Test
    void sansJetonOuAvecJetonDeRafraichissement401() throws Exception {
        mvc.perform(get("/rendezvous")).andExpect(status().isUnauthorized());
        mvc.perform(get("/rendezvous").header(AUTH, "Bearer pas-un-jwt")).andExpect(status().isUnauthorized());
        mvc.perform(get("/rendezvous").header(AUTH, jeton(Map.of("user_id", 1, "token_type", "refresh"))))
                .andExpect(status().isUnauthorized());
        // santé et Swagger restent libres
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
    }

    @Test
    void unPatientGereSesPropresRendezVous() throws Exception {
        String patientA = jetonPatient(1);
        mvc.perform(post("/rendezvous").header(AUTH, patientA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(1, 1, NEUF_HEURES)))
                .andExpect(status().isCreated());
        long id = dernierId();
        mvc.perform(get("/rendezvous/{id}", id).header(AUTH, patientA)).andExpect(status().isOk());
        mvc.perform(put("/rendezvous/{id}", id).header(AUTH, patientA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(1, 1, DIX_HEURES)))
                .andExpect(status().isOk());
        mvc.perform(delete("/rendezvous/{id}", id).header(AUTH, patientA)).andExpect(status().isNoContent());
    }

    @Test
    void unPatientNAccedePasAuxRendezVousDUnAutre() throws Exception {
        creer(2, 1, NEUF_HEURES).andExpect(status().isCreated()); // pris par la réception pour le patient B
        long rdvDeB = dernierId();
        String patientA = jetonPatient(1);

        mvc.perform(get("/rendezvous/{id}", rdvDeB).header(AUTH, patientA)).andExpect(status().isNotFound());
        mvc.perform(put("/rendezvous/{id}", rdvDeB).header(AUTH, patientA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(1, 1, DIX_HEURES)))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/rendezvous/{id}", rdvDeB).header(AUTH, patientA)).andExpect(status().isNotFound());
        mvc.perform(get("/rendezvous").param("patientId", patient(2).toString()).header(AUTH, patientA))
                .andExpect(status().isForbidden());
        mvc.perform(post("/rendezvous").header(AUTH, patientA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(2, 1, DIX_HEURES)))
                .andExpect(status().isForbidden());

        // sans filtre, la liste ne contient que les siens
        mvc.perform(post("/rendezvous").header(AUTH, patientA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(1, 1, DIX_HEURES)))
                .andExpect(status().isCreated());
        mvc.perform(get("/rendezvous").header(AUTH, patientA))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].patientId").value(patient(1).toString()));

        // le rendez-vous de B n'a pas changé
        RendezVous deB = repository.findById(rdvDeB).orElseThrow();
        assertThat(deB.estAnnule()).isFalse();
        assertThat(deB.getDateHeure()).isEqualTo(NEUF_HEURES);
    }

    @Test
    void unJetonPatientSansPatientIdValide403() throws Exception {
        mvc.perform(get("/rendezvous").header(AUTH, jeton(Map.of("role", "PATIENT"))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/rendezvous").header(AUTH, jeton(Map.of("role", "PATIENT", "patientId", "abc"))))
                .andExpect(status().isForbidden());
    }

    // --- rôles autorisés sur /rendezvous ---

    @Test
    void comptableOuJetonSansRole403() throws Exception {
        creer(1, 1, NEUF_HEURES).andExpect(status().isCreated());
        long id = dernierId();
        for (String refuse : List.of(jeton(Map.of("user_id", 7, "role", "COMPTABLE")),
                jeton(Map.of("user_id", 8)), jeton(Map.of("user_id", 9, "role", "INCONNU")))) {
            mvc.perform(get("/rendezvous").header(AUTH, refuse)).andExpect(status().isForbidden());
            mvc.perform(get("/rendezvous/{id}", id).header(AUTH, refuse)).andExpect(status().isForbidden());
            mvc.perform(post("/rendezvous").header(AUTH, refuse).contentType(MediaType.APPLICATION_JSON)
                            .content(json(1, 1, DIX_HEURES)))
                    .andExpect(status().isForbidden());
            mvc.perform(put("/rendezvous/{id}", id).header(AUTH, refuse).contentType(MediaType.APPLICATION_JSON)
                            .content(json(1, 1, DIX_HEURES)))
                    .andExpect(status().isForbidden());
            mvc.perform(delete("/rendezvous/{id}", id).header(AUTH, refuse)).andExpect(status().isForbidden());
        }
        // rien n'a changé
        assertThat(repository.count()).isEqualTo(1);
        RendezVous rdv = repository.findById(id).orElseThrow();
        assertThat(rdv.estAnnule()).isFalse();
        assertThat(rdv.getDateHeure()).isEqualTo(NEUF_HEURES);
    }

    @Test
    void lesQuatreRolesAutorisesAccedentAuxRendezVous() throws Exception {
        // rendez-vous chez le médecin du jeton MEDECIN_ACCEPTE : sinon il serait "introuvable" pour lui
        mvc.perform(post("/rendezvous").header(AUTH, MEDECIN_ACCEPTE)
                        .contentType(MediaType.APPLICATION_JSON).content(json(1, MEDECIN_SECURISE, NEUF_HEURES)))
                .andExpect(status().isCreated());
        long id = dernierId();
        for (String autorise : List.of(jetonPatient(1), RECEPTION, MEDECIN_ACCEPTE,
                jeton(Map.of("user_id", 2, "role", "ADMIN")))) {
            mvc.perform(get("/rendezvous").header(AUTH, autorise)).andExpect(status().isOk());
            // GET /rendezvous/{id} avec le jeton du médecin : l'appel de ms-consultation-service
            mvc.perform(get("/rendezvous/{id}", id).header(AUTH, autorise)).andExpect(status().isOk());
        }
    }

    // --- rôle MEDECIN : seulement ses rendez-vous ---

    @Test
    void unMedecinNeVoitQueSesRendezVous() throws Exception {
        String medecinA = MEDECIN_ACCEPTE; // médecin n° 5
        long medecinB = 1;
        mvc.perform(post("/rendezvous").header(AUTH, medecinA)
                        .contentType(MediaType.APPLICATION_JSON).content(json(1, MEDECIN_SECURISE, NEUF_HEURES)))
                .andExpect(status().isCreated());
        long rdvDeA = dernierId();
        creer(2, medecinB, DIX_HEURES).andExpect(status().isCreated());
        long rdvDeB = dernierId();

        // sans filtre, ou avec son propre numéro : uniquement les siens
        mvc.perform(get("/rendezvous").header(AUTH, medecinA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(rdvDeA))
                .andExpect(jsonPath("$[0].medecinId").value(MEDECIN_SECURISE));
        mvc.perform(get("/rendezvous").param("medecinId", String.valueOf(MEDECIN_SECURISE)).header(AUTH, medecinA))
                .andExpect(jsonPath("$.length()").value(1));
        // un filtre sur un patient ne fait pas apparaître les rendez-vous de B
        mvc.perform(get("/rendezvous").param("patientId", patient(2).toString()).header(AUTH, medecinA))
                .andExpect(jsonPath("$.length()").value(0));

        // la liste de B : refusée
        mvc.perform(get("/rendezvous").param("medecinId", String.valueOf(medecinB)).header(AUTH, medecinA))
                .andExpect(status().isForbidden());

        // le rendez-vous de B : "introuvable" en lecture, modification et annulation
        mvc.perform(get("/rendezvous/{id}", rdvDeB).header(AUTH, medecinA)).andExpect(status().isNotFound());
        mvc.perform(put("/rendezvous/{id}", rdvDeB).header(AUTH, medecinA).contentType(MediaType.APPLICATION_JSON)
                        .content(json(2, medecinB, NEUF_HEURES)))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/rendezvous/{id}", rdvDeB).header(AUTH, medecinA)).andExpect(status().isNotFound());

        // le rendez-vous de B n'a pas changé
        RendezVous deB = repository.findById(rdvDeB).orElseThrow();
        assertThat(deB.estAnnule()).isFalse();
        assertThat(deB.getDateHeure()).isEqualTo(DIX_HEURES);
        assertThat(deB.getMedecinId()).isEqualTo(medecinB);
    }

    // --- outils ---

    private static String jetonPatient(long n) {
        return jeton(Map.of("user_id", 100 + n, "role", "PATIENT", "patientId", patient(n).toString()));
    }

    /** Jeton signé avec la clé de test, comme ceux de ms-patient-service et ms-medecin-service. */
    private static String jeton(Map<String, Object> claims) {
        var encodeur = new NimbusJwtEncoder(new ImmutableSecret<>(
                new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256")));
        var contenu = JwtClaimsSet.builder().issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600));
        claims.forEach(contenu::claim);
        return "Bearer " + encodeur.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), contenu.build())).getTokenValue();
    }

    private ResultActions creer(long patientId, long medecinId, LocalDateTime dateHeure) throws Exception {
        return mvc.perform(post("/rendezvous").header(AUTH, RECEPTION).contentType(MediaType.APPLICATION_JSON)
                .content(json(patientId, medecinId, dateHeure)));
    }

    private ResultActions reporter(long id, long patientId, long medecinId, LocalDateTime dateHeure)
            throws Exception {
        return mvc.perform(put("/rendezvous/{id}", id).header(AUTH, RECEPTION).contentType(MediaType.APPLICATION_JSON)
                .content(json(patientId, medecinId, dateHeure)));
    }

    private static String json(long patientId, long medecinId, LocalDateTime dateHeure) {
        return "{\"patientId\":\"%s\",\"medecinId\":%d,\"dateHeure\":\"%s\"}"
                .formatted(patient(patientId), medecinId, dateHeure);
    }

    /** ms-patient-service identifie les patients par UUID. */
    private static UUID patient(long n) {
        return new UUID(0, n);
    }

    private long dernierId() {
        return repository.findAll().stream().mapToLong(RendezVous::getId).max().orElseThrow();
    }

    private static HttpServer demarrerAutresServices() {
        try {
            HttpServer serveur = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            serveur.createContext("/api/auth/token/", echange ->
                    repondre(echange, 200, "{\"access\":\"patient-" + jetonPatient.get() + "\"}"));
            serveur.createContext("/api/patients/", echange ->
                    repondre(echange, !("Bearer patient-" + jetonPatient.get()).equals(
                                    echange.getRequestHeaders().getFirst("Authorization")) ? 401
                                    : echange.getRequestURI().getPath().endsWith("/" + patient(99) + "/") ? 404 : 200,
                            "{\"id\":\"" + patient(1) + "\",\"nom\":\"Trabelsi\"}"));
            serveur.createContext("/medecins/", echange -> {
                appelsMedecin.incrementAndGet();
                String chemin = echange.getRequestURI().getPath();
                boolean sansJeton = !MEDECIN_ACCEPTE.equals(
                        echange.getRequestHeaders().getFirst("Authorization"));
                int code = medecinEnPanne ? 500
                        : chemin.contains("/99/") ? 404
                        : chemin.contains("/" + MEDECIN_SECURISE + "/") && sansJeton ? 401 : 200;
                repondre(echange, code, """
                        [{"jour":"%1$s","creneau":"09:00-09:30"},
                         {"jour":"%1$s","creneau":"10:00-10:30"}]""".formatted(DEMAIN));
            });
            serveur.start();
            return serveur;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void repondre(HttpExchange echange, int code, String json) throws IOException {
        byte[] corps = json.getBytes(StandardCharsets.UTF_8);
        echange.getResponseHeaders().add("Content-Type", "application/json");
        echange.sendResponseHeaders(code, corps.length);
        echange.getResponseBody().write(corps);
        echange.close();
    }
}
