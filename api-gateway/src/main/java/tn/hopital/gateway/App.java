package tn.hopital.gateway;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.oauth2.jwt.*;
import javax.crypto.spec.SecretKeySpec;
@SpringBootApplication
public class App {
  public static void main(String[] a){ SpringApplication.run(App.class,a); }
  @Bean ReactiveJwtDecoder decoder(@Value("${jwt.secret}") String s){
    return NimbusReactiveJwtDecoder.withSecretKey(new SecretKeySpec(s.getBytes(),"HmacSHA256")).build();
  }
  @Bean SecurityWebFilterChain chain(ServerHttpSecurity http){
    return http.csrf(c->c.disable())
      .authorizeExchange(x->x.pathMatchers("/auth/**").permitAll().anyExchange().authenticated())
      .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults())).build();
  }
}
