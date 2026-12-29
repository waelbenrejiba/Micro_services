package com.hopital.rendezvous;

import com.hopital.rendezvous.client.DisponibiliteDto;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;

/** Le 11 janvier 2027 est un lundi. */
class DisponibiliteDtoTest {

    @ParameterizedTest
    @CsvSource({
            "Lundi,      09:00-12:00, 2027-01-11T09:00, true",
            "LUNDI,      9h-12h30,    2027-01-11T12:00, true",
            "lundi,      09:00-12:00, 2027-01-18T11:30, true",
            "2027-01-11, 09:00-09:30, 2027-01-11T09:00, true",
            "11/01/2027, 09:00,       2027-01-11T09:00, true",
            "Mardi,      09:00-12:00, 2027-01-11T09:00, false",
            "2027-01-11, 09:00-12:00, 2027-01-18T09:00, false",
            "Lundi,      09:00-12:00, 2027-01-11T12:00, false",
            "Lundi,      09:00-12:00, 2027-01-11T08:30, false",
            "Lundi,      09:00-12:00, 2027-01-11T09:10, false",
            "Lundi,      09:00,       2027-01-11T09:30, false",
            "Lundi,      matin,       2027-01-11T09:00, false",
            "Lundi,      25:00-26:00, 2027-01-11T09:00, false",
            "bientôt,    09:00-12:00, 2027-01-11T09:00, false"
    })
    void accepte(String jour, String creneau, LocalDateTime dateHeure, boolean attendu) {
        assertThat(new DisponibiliteDto(jour, creneau).accepte(dateHeure)).isEqualTo(attendu);
    }
}
