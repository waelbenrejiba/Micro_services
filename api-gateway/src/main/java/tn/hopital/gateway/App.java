package tn.hopital.gateway;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.*;
import javax.crypto.spec.SecretKeySpec;
@SpringBootApplication
public class App {
  public static void main(String[] a){ SpringApplication.run(App.class,a); }
  @Bean ReactiveJwtDecoder decoder(@Value("${jwt.secret}") String s){
    var d=NimbusReactiveJwtDecoder.withSecretKey(new SecretKeySpec(s.getBytes(),"HmacSHA256")).build();
    // le jeton "refresh" de Django sert seulement à obtenir un nouveau jeton, pas à appeler l'API
    OAuth2TokenValidator<Jwt> pasRefresh=j->"refresh".equals(j.getClaimAsString("token_type"))
      ? OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","Jeton de rafraîchissement refusé",null))
      : OAuth2TokenValidatorResult.success();
    d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefault(),pasRefresh));
    return d;
  }
  @Bean SecurityWebFilterChain chain(ServerHttpSecurity http){
    return http.csrf(c->c.disable())
      // /actuator/** n'existe que sur le port de management (8081, non publié), pas sur 8080
      .authorizeExchange(x->x.pathMatchers("/auth/**","/actuator/health","/actuator/prometheus").permitAll().anyExchange().authenticated())
      .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults())).build();
  }
}
