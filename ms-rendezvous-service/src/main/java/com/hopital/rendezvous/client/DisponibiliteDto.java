package com.hopital.rendezvous.client;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Élément de GET /medecins/{id}/disponibilites. ms-medecin-service stocke jour et
 * creneau en texte libre, on accepte donc plusieurs écritures :
 * <ul>
 *   <li>jour : "2027-01-11", "11/01/2027" ou "Lundi" (toutes les semaines) ;</li>
 *   <li>creneau : "09:00-12:00", "9h-12h30" ou "09:00" (30 minutes).</li>
 * </ul>
 */
public record DisponibiliteDto(String jour, String creneau) {

    /** Durée d'un rendez-vous. Ils commencent à l'heure pile ou à la demie. */
    public static final int DUREE_MINUTES = 30;

    private static final Logger log = LoggerFactory.getLogger(DisponibiliteDto.class);
    private static final DateTimeFormatter DATE_FR = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final Pattern HEURE = Pattern.compile("(\\d{1,2})\\s*[:hH]\\s*(\\d{2})?");

    /** Vrai si un rendez-vous commençant à cette date tient entièrement dans le créneau. */
    public boolean accepte(LocalDateTime dateHeure) {
        if (jour == null || creneau == null) {
            return false;
        }
        try {
            return memeJour(dateHeure.toLocalDate()) && dansLeCreneau(dateHeure.toLocalTime());
        } catch (DateTimeException e) {
            log.warn("Disponibilité illisible ignorée : jour='{}', creneau='{}'", jour, creneau);
            return false;
        }
    }

    private boolean memeJour(LocalDate date) {
        String texte = jour.strip();
        for (DayOfWeek j : DayOfWeek.values()) {
            if (texte.equalsIgnoreCase(j.getDisplayName(TextStyle.FULL, Locale.FRENCH))
                    || texte.equalsIgnoreCase(j.name())) {
                return date.getDayOfWeek() == j;
            }
        }
        return date.equals(texte.contains("/") ? LocalDate.parse(texte, DATE_FR) : LocalDate.parse(texte));
    }

    private boolean dansLeCreneau(LocalTime heure) {
        List<Integer> bornes = new ArrayList<>();
        Matcher m = HEURE.matcher(creneau);
        while (m.find()) {
            int minutes = m.group(2) == null ? 0 : Integer.parseInt(m.group(2));
            bornes.add(LocalTime.of(Integer.parseInt(m.group(1)), minutes).toSecondOfDay() / 60);
        }
        if (bornes.isEmpty()) {
            throw new DateTimeException("aucune heure dans le créneau");
        }
        int debut = bornes.get(0);
        int fin = bornes.size() > 1 ? bornes.get(1) : debut + DUREE_MINUTES;
        int demande = heure.getHour() * 60 + heure.getMinute();
        boolean pileOuDemie = demande % DUREE_MINUTES == 0 && heure.getSecond() == 0 && heure.getNano() == 0;
        return pileOuDemie && demande >= debut && demande + DUREE_MINUTES <= fin;
    }
}
