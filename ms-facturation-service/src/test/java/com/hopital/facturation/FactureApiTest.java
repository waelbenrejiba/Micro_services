package com.hopital.facturation;

import com.hopital.facturation.entity.Facture;
import com.hopital.facturation.repository.FactureRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** API REST et règles d'accès, avec de vrais jetons HS256 vérifiés par Spring Security. */
class FactureApiTest extends TestAvecKafka {

    private static final UUID PATIENT_A = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID PATIENT_B = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private static final String COMPTABLE = bearer(Map.of("role", "COMPTABLE"));
    private static final String ADMIN = bearer(Map.of("role", "ADMIN"));
    private static final String MEDECIN = bearer(Map.of("role", "MEDECIN", "medecinId", 1));
    private static final String RECEPTION = bearer(Map.of("token_type", "access", "user_id", 1));
    private static final String PATIENT_A_JETON =
            bearer(Map.of("role", "PATIENT", "patientId", PATIENT_A.toString(), "token_type", "access"));

    @Autowired MockMvc mvc;
    @Autowired FactureRepository repository;

    private Long factureA;
    private Long factureAPayee;
    private Long factureB;

    @BeforeEach
    void preparer() {
        repository.deleteAll();
        factureA = creer("67a1f0c2e4b0a1b2c3d4e001", PATIENT_A).getId();
        Facture payee = creer("67a1f0c2e4b0a1b2c3d4e002", PATIENT_A);
        payee.payer(null);
        factureAPayee = repository.saveAndFlush(payee).getId();
        factureB = creer("67a1f0c2e4b0a1b2c3d4e003", PATIENT_B).getId();
    }

    // ----- comptable -----

    @Test
    void comptableConsulteUneFacture() throws Exception {
        mvc.perform(get("/factures/" + factureA).header("Authorization", COMPTABLE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("NON_PAYEE"))
                .andExpect(jsonPath("$.montant").value(60.0))
                .andExpect(jsonPath("$.consultationId").value("67a1f0c2e4b0a1b2c3d4e001"));
    }

    @Test
    void listePlusRecentesDAbordEtFiltreParStatut() throws Exception {
        mvc.perform(get("/factures").header("Authorization", COMPTABLE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[0].id").value(factureB));
        mvc.perform(get("/factures?statut=NON_PAYEE").header("Authorization", ADMIN))
                .andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get("/factures?statut=PAYEE").header("Authorization", ADMIN))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(factureAPayee));
    }

    @Test
    void facturesDUnPatient() throws Exception {
        mvc.perform(get("/factures/patient/" + PATIENT_A).header("Authorization", COMPTABLE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get("/factures/patient/" + UUID.randomUUID()).header("Authorization", COMPTABLE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void paiementAvecMode() throws Exception {
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", COMPTABLE)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"modePaiement\":\"CARTE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("PAYEE"))
                .andExpect(jsonPath("$.modePaiement").value("CARTE"))
                .andExpect(jsonPath("$.datePaiement").value(notNullValue()));
    }

    @Test
    void paiementSansCorps() throws Exception {
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", ADMIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("PAYEE"))
                .andExpect(jsonPath("$.modePaiement").value(nullValue()));
    }

    @Test
    void doublePaiementRefuse() throws Exception {
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", COMPTABLE))
                .andExpect(status().isOk());
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", COMPTABLE))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("La facture " + factureA + " est déjà payée"));
    }

    @Test
    void factureInconnue404() throws Exception {
        mvc.perform(get("/factures/999999").header("Authorization", COMPTABLE))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
        mvc.perform(put("/factures/999999/paiement").header("Authorization", COMPTABLE))
                .andExpect(status().isNotFound());
    }

    @Test
    void requetesInvalides400() throws Exception {
        mvc.perform(get("/factures?statut=INCONNU").header("Authorization", COMPTABLE))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/factures/patient/pas-un-uuid").header("Authorization", COMPTABLE))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", COMPTABLE)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"modePaiement\":\"BITCOIN\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void pasDeCreationParPost() throws Exception {
        mvc.perform(post("/factures").header("Authorization", COMPTABLE)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isMethodNotAllowed());
    }

    // ----- authentification et rôles -----

    @Test
    void sansJetonOuJetonInvalide401() throws Exception {
        mvc.perform(get("/factures")).andExpect(status().isUnauthorized());
        mvc.perform(get("/factures").header("Authorization",
                        "Bearer " + jeton(Map.of("role", "COMPTABLE"), "une-autre-cle-de-32-caracteres-au-moins")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void jetonRefreshRefuse401() throws Exception {
        mvc.perform(get("/factures").header("Authorization",
                        bearer(Map.of("role", "COMPTABLE", "token_type", "refresh"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void medecinEtReceptionInterdits403() throws Exception {
        mvc.perform(get("/factures").header("Authorization", MEDECIN)).andExpect(status().isForbidden());
        mvc.perform(get("/factures").header("Authorization", RECEPTION)).andExpect(status().isForbidden());
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", MEDECIN))
                .andExpect(status().isForbidden());
    }

    @Test
    void routesTechniquesLibres() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mvc.perform(get("/actuator/prometheus")).andExpect(status().isOk());
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
    }

    // ----- patient -----

    @Test
    void patientVoitSeulementSesFactures() throws Exception {
        mvc.perform(get("/factures").header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get("/factures?statut=NON_PAYEE").header("Authorization", PATIENT_A_JETON))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(factureA));
        mvc.perform(get("/factures/" + factureA).header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isOk());
        mvc.perform(get("/factures/patient/" + PATIENT_A).header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void patientNeVoitPasLesFacturesDUnAutre() throws Exception {
        mvc.perform(get("/factures/" + factureB).header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isNotFound());
        mvc.perform(get("/factures/patient/" + PATIENT_B).header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isForbidden());
    }

    @Test
    void patientNePeutPasPayer() throws Exception {
        mvc.perform(put("/factures/" + factureA + "/paiement").header("Authorization", PATIENT_A_JETON))
                .andExpect(status().isForbidden());
    }

    @Test
    void patientSansPatientIdValide403() throws Exception {
        mvc.perform(get("/factures").header("Authorization", bearer(Map.of("role", "PATIENT"))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/factures").header("Authorization",
                        bearer(Map.of("role", "PATIENT", "patientId", "pas-un-uuid"))))
                .andExpect(status().isForbidden());
    }

    private Facture creer(String consultationId, UUID patientId) {
        return repository.saveAndFlush(new Facture(consultationId, 12L, patientId, 1L, new BigDecimal("60.000")));
    }
}
