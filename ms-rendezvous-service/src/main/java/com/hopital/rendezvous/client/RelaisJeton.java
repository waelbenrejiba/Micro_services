package com.hopital.rendezvous.client;

import feign.RequestInterceptor;
import feign.RequestTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/**
 * Transmet le jeton JWT de l'utilisateur aux services appelés par OpenFeign :
 * ms-medecin-service refuse (401) toute requête sans jeton. Un appel qui porte déjà
 * un jeton (voir {@link ComptePatient}) est laissé tel quel.
 */
@Component
public class RelaisJeton implements RequestInterceptor {

    @Override
    public void apply(RequestTemplate requete) {
        if (requete.headers().containsKey(HttpHeaders.AUTHORIZATION)) {
            return;
        }
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributs) {
            String jeton = attributs.getRequest().getHeader(HttpHeaders.AUTHORIZATION);
            if (jeton != null) {
                requete.header(HttpHeaders.AUTHORIZATION, jeton);
            }
        }
    }
}
