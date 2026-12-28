package com.hopital.rendezvous.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;

import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;

/**
 * Toute requête doit porter un jeton JWT valide (HS256, clé commune JWT_SECRET), sauf
 * la santé, les métriques et Swagger. /rendezvous n'accepte que les rôles PATIENT, MEDECIN,
 * RECEPTIONNISTE et ADMIN (claim "role") : COMPTABLE ou jeton sans rôle, 403.
 * Les droits du rôle PATIENT sont vérifiés dans le contrôleur (voir {@link AccesPatient}).
 * Profil "demo" : aucun jeton demandé, le service tourne seul avec de faux services.
 */
@Configuration
public class SecurityConfig {

    private static final String[] LIBRES = {
            "/actuator/**", "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**", "/error"};

    /** Rôles qui ont accès aux rendez-vous (le comptable n'en a pas besoin). */
    private static final String[] ROLES_AUTORISES = {"PATIENT", "MEDECIN", "RECEPTIONNISTE", "ADMIN"};

    @Bean
    @Profile("!demo")
    SecurityFilterChain securite(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers(LIBRES).permitAll()
                        .requestMatchers("/rendezvous", "/rendezvous/**").hasAnyRole(ROLES_AUTORISES)
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(rolesDuJeton())))
                .build();
    }

    @Bean
    @Profile("demo")
    SecurityFilterChain demo(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(a -> a.anyRequest().permitAll())
                .build();
    }

    @Bean
    JwtDecoder jwtDecoder(@Value("${security.jwt.secret}") String secret) {
        NimbusJwtDecoder decodeur = NimbusJwtDecoder
                .withSecretKey(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"))
                .build();
        decodeur.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefault(), refusRefresh()));
        return decodeur;
    }

    /** Claim "role" du jeton (par exemple "MEDECIN") → autorité ROLE_MEDECIN, lue par hasAnyRole. */
    private static JwtAuthenticationConverter rolesDuJeton() {
        JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
        roles.setAuthoritiesClaimName("role");
        roles.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter convertisseur = new JwtAuthenticationConverter();
        convertisseur.setJwtGrantedAuthoritiesConverter(roles);
        return convertisseur;
    }

    /** Le jeton de rafraîchissement de ms-patient-service ne donne aucun accès. */
    private static OAuth2TokenValidator<Jwt> refusRefresh() {
        return jwt -> "refresh".equals(jwt.getClaimAsString("token_type"))
                ? OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Jeton de rafraîchissement refusé", null))
                : OAuth2TokenValidatorResult.success();
    }
}
