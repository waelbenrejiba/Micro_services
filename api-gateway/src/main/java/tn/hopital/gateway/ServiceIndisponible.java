package tn.hopital.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.UnknownHostException;
import java.util.LinkedHashMap;
import org.springframework.cloud.gateway.route.Route;
import org.springframework.cloud.gateway.support.NotFoundException;
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebExceptionHandler;
import reactor.core.publisher.Mono;

/**
 * Service injoignable : réponse 503 avec un message JSON clair.
 * Sans cette classe, un « Connection refused » (service arrêté mais encore dans le cache Eureka)
 * donnait un 500. Aucune requête n'est réessayée : un POST ou un PUT n'est jamais rejoué.
 */
@Component
@Order(-2) // passe avant le gestionnaire d'erreurs par défaut de Spring Boot (ordre -1)
public class ServiceIndisponible implements WebExceptionHandler {

  private final ObjectMapper json = new ObjectMapper();

  @Override
  public Mono<Void> handle(ServerWebExchange echange, Throwable erreur) {
    var reponse = echange.getResponse();
    if (!injoignable(erreur) || reponse.isCommitted()) {
      return Mono.error(erreur); // les autres erreurs gardent leur traitement habituel
    }
    Route route = echange.getAttribute(ServerWebExchangeUtils.GATEWAY_ROUTE_ATTR);
    String service = route == null ? "le service demandé" : route.getUri().getHost();

    var corps = new LinkedHashMap<String, Object>();
    corps.put("status", 503);
    corps.put("erreur", "Service indisponible");
    corps.put("message", service + " est momentanément injoignable, réessayez dans quelques secondes.");
    corps.put("path", echange.getRequest().getPath().value());
    byte[] octets;
    try {
      octets = json.writeValueAsBytes(corps);
    } catch (Exception e) {
      return Mono.error(erreur);
    }
    reponse.setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
    reponse.getHeaders().setContentType(MediaType.APPLICATION_JSON);
    return reponse.writeWith(Mono.just(reponse.bufferFactory().wrap(octets)));
  }

  /** Connexion refusée ou expirée, hôte introuvable, ou aucune instance dans Eureka. */
  static boolean injoignable(Throwable erreur) {
    for (Throwable e = erreur; e != null; e = e.getCause()) {
      if (e instanceof ConnectException || e instanceof NoRouteToHostException
          || e instanceof UnknownHostException
          || (e instanceof NotFoundException nf && nf.getStatusCode().value() == 503)) {
        return true;
      }
    }
    return false;
  }
}
