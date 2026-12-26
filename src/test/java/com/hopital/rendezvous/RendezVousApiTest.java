package com.hopital.rendezvous;

import com.hopital.rendezvous.entity.RendezVous;
import com.hopital.rendezvous.repository.RendezVousRepository;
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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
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
        "patient.compte.mot-de-passe=test"
})
@AutoConfigureMockMvc
class RendezVousApiTest {

    private static final LocalDate DEMAIN = LocalDate.now().plusDays(1);
    private static final LocalDateTime NEUF_HEURES = DEMAIN.atTime(9, 0);
    private static final LocalDateTime DIX_HEURES = DEMAIN.atTime(10, 0);

    /** Ce médecin exige un jeton, comme le vrai ms-medecin-service. */
    private static final int MEDECIN_SECURISE = 5;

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

        mvc.perform(get("/rendezvous/{id}", dernierId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.patientId").value(patient(1).toString()));
        mvc.perform(get("/rendezvous").param("patientId", patient(1).toString()))
                .andExpect(jsonPath("$.length()").value(1));
        mvc.perform(get("/rendezvous").param("patientId", patient(2).toString()))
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

        mvc.perform(delete("/rendezvous/{id}", id)).andExpect(status().isNoContent());
        mvc.perform(get("/rendezvous/{id}", id)).andExpect(jsonPath("$.statut").value("ANNULE"));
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
        mvc.perform(get("/rendezvous/999999")).andExpect(status().isNotFound());
    }

    @Test
    void transmettreLeJetonAuServiceMedecin() throws Exception {
        // sans jeton : 401, et le disjoncteur ne doit pas compter cela comme une panne
        for (int i = 0; i < 6; i++) {
            creer(1, MEDECIN_SECURISE, NEUF_HEURES).andExpect(status().isUnauthorized());
        }
        assertThat(disjoncteurs.circuitBreaker("medecin").getState())
                .isEqualTo(CircuitBreaker.State.CLOSED);

        mvc.perform(post("/rendezvous").header("Authorization", "Bearer jeton-test")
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
        mvc.perform(post("/rendezvous").contentType(MediaType.APPLICATION_JSON).content("{}"))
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

    // --- outils ---

    private ResultActions creer(long patientId, long medecinId, LocalDateTime dateHeure) throws Exception {
        return mvc.perform(post("/rendezvous").contentType(MediaType.APPLICATION_JSON)
                .content(json(patientId, medecinId, dateHeure)));
    }

    private ResultActions reporter(long id, long patientId, long medecinId, LocalDateTime dateHeure)
            throws Exception {
        return mvc.perform(put("/rendezvous/{id}", id).contentType(MediaType.APPLICATION_JSON)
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
                boolean sansJeton = !"Bearer jeton-test".equals(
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
