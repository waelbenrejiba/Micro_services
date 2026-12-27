package tn.hopital.medecin;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import javax.crypto.spec.SecretKeySpec;
@Configuration
public class SecurityConfig {
  @Value("${jwt.secret}") String secret;
  private SecretKeySpec key(){ return new SecretKeySpec(secret.getBytes(),"HmacSHA256"); }
  @Bean PasswordEncoder passwordEncoder(){ return new BCryptPasswordEncoder(); }
  @Bean JwtEncoder encoder(){ return new NimbusJwtEncoder(new ImmutableSecret<>(key())); }
  @Bean JwtDecoder decoder(){ return NimbusJwtDecoder.withSecretKey(key()).build(); }
  @Bean SecurityFilterChain chain(HttpSecurity http) throws Exception {
    return http.csrf(c->c.disable())
      .authorizeHttpRequests(a->a.requestMatchers("/auth/**","/error","/actuator/health","/actuator/prometheus").permitAll().anyRequest().authenticated())
      .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults())).build();
  }
}
