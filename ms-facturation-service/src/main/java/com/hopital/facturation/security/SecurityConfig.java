package com.hopital.facturation.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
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
 * Jetons HS256 signés avec JWT_SECRET, par ms-medecin-service ou ms-patient-service.
 * Le rôle est lu dans le claim "role". Sans jeton : 401 ; mauvais rôle : 403.
 */
@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain filtres(HttpSecurity http) throws Exception {
        return http
                // API sans cookie de session (jeton dans l'en-tête Authorization) : CSRF inutile
                .csrf(csrf -> csrf.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                // règles lues dans l'ordre, la première qui correspond s'applique
                .authorizeHttpRequests(regles -> regles
                        // santé (Docker), métriques (Prometheus) et Swagger : sans jeton
                        .requestMatchers("/actuator/health/**", "/actuator/prometheus",
                                "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**", "/error").permitAll()
                        // le patient lit (ses factures seulement, voir FactureService), il ne paie pas en ligne
                        .requestMatchers(HttpMethod.GET, "/factures/**").hasAnyRole("COMPTABLE", "ADMIN", "PATIENT")
                        .requestMatchers("/factures/**").hasAnyRole("COMPTABLE", "ADMIN")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o.jwt(jwt -> jwt.jwtAuthenticationConverter(rolesDuJeton())))
                .build();
    }

    @Bean
    JwtDecoder jwtDecoder(@Value("${security.jwt.secret}") String secret) {
        SecretKeySpec cle = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(cle).build();
        // signature et date d'expiration (validateurs par défaut), puis refus des jetons "refresh"
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefault(), refusRefresh()));
        return decoder;
    }

    /** Le jeton "refresh" de Django sert à obtenir un nouveau jeton, jamais à appeler l'API. */
    static OAuth2TokenValidator<Jwt> refusRefresh() {
        return jwt -> "refresh".equals(jwt.getClaimAsString("token_type"))
                ? OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Jeton de rafraîchissement refusé", null))
                : OAuth2TokenValidatorResult.success();
    }

    /** claim "role" = "COMPTABLE" devient l'autorité ROLE_COMPTABLE. */
    static JwtAuthenticationConverter rolesDuJeton() {
        JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
        roles.setAuthoritiesClaimName("role");
        roles.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter convertisseur = new JwtAuthenticationConverter();
        convertisseur.setJwtGrantedAuthoritiesConverter(roles);
        return convertisseur;
    }
}
