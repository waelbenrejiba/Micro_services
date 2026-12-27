package com.hopital.rendezvous;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Profil "demo" : le service tourne seul, sans jeton. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:rendezvous_demo;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
@ActiveProfiles("demo")
@AutoConfigureMockMvc
class ProfilDemoTest {

    @Autowired MockMvc mvc;

    @Test
    void sansJetonEnProfilDemo() throws Exception {
        mvc.perform(get("/rendezvous")).andExpect(status().isOk());
    }
}
