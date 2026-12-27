# Observabilité

Démarrée avec le reste du projet (`docker compose up --build` à la racine).

| Outil | Adresse | Rôle |
|---|---|---|
| Prometheus | http://localhost:9090 (cibles : `/targets`) | lit les métriques des 8 services toutes les 10 s |
| Grafana | http://localhost:3000, `admin` / `GRAFANA_ADMIN_PASSWORD` (démo : `grafana-demo-2026`) | tableau de bord « Hôpital : santé des microservices », dossier *Hôpital* |
| Zipkin | http://localhost:9411 | traces des requêtes à travers les services Java |

La source de données et le tableau de bord sont provisionnés au démarrage (`grafana/provisioning/`,
`grafana/dashboards/hopital.json`) : rien à configurer à la main.

## Métriques

| Service | Bibliothèque | Adresse lue par Prometheus (réseau Docker seulement) |
|---|---|---|
| api-gateway | Micrometer | `api-gateway:8081/actuator/prometheus` : **port de management séparé, non publié** ; rien sur le port 8080 (404) |
| discovery, config, médecin, rendez-vous, facturation | Micrometer | `/actuator/prometheus` |
| ms-consultation-service (Node) | `prom-client` | `/metrics` |
| ms-patient-service (Django) | `django-prometheus` | `/metrics`, en mode multi-processus (`PROMETHEUS_MULTIPROC_DIR`) : les 3 workers gunicorn sont additionnés |

Les histogrammes de durée HTTP sont activés dans le config-service (`percentiles-histogram`) : c'est ce qui
permet à Prometheus de calculer le p95. Le service Node produit un histogramme de même nom et mêmes étiquettes
(`http_server_requests_seconds`, `method`, `uri`, `status`) : une seule requête Grafana sert à tous.

## Tableau de bord

| Panneau | Requête (résumé) |
|---|---|
| Services UP / DOWN | `up` |
| Requêtes par seconde | `rate(http_server_requests_seconds_count)` + équivalent Django, hors `/actuator`, `/health`, `/metrics` |
| Latence p95, ligne rouge à 500 ms | `histogram_quantile(0.95, ...)` sur les histogrammes |
| Erreurs 5xx par seconde | `status=~"5.."` (0 affiché pour un service sans erreur) |
| Disjoncteurs | `resilience4j_circuitbreaker_state` : ms-rendezvous-service (`patient`, `medecin`) et ms-consultation-service (`rendezvous`, opossum, exposé sous le même nom) |
| Retard du consommateur Kafka | `kafka_consumer_fetch_manager_records_lag` du groupe `ms-facturation-service` |

### Latence de la facturation : à chaud et au démarrage (mesuré le 27/12/2026)

À chaud : 200 requêtes via la gateway, 50 par route, service démarré depuis 5 minutes.
p95 lu dans Prometheus, côté ms-facturation-service :

| Route | p95 Prometheus | p95 vu par le client (gateway incluse) |
|---|---|---|
| GET /factures | 13 ms | 105 ms |
| GET /factures/{id} | 14 ms | 109 ms |
| GET /factures/patient/{patientId} | 14 ms | 109 ms |
| PUT /factures/{id}/paiement (200 et 409) | 15 ms | 100 ms |

Effet du démarrage : juste après un redémarrage, **la première requête** prend environ 650 ms
(637 ms dans le service, trace Zipkin : 159 ms pour préparer la vérification du jeton, 457 ms pour le
premier passage dans le contrôleur et la base). Les suivantes reviennent sous 200 ms, puis à environ 15 ms.
Sur la fenêtre d'une minute du panneau, s'il y a peu de requêtes, cette seule requête lente fait dépasser
500 ms au p95. C'est ce qui arrive après le test de panne de `scripts/demo-e2e.sh`, qui arrête puis
redémarre la facturation. Le pic disparaît de lui-même après une minute. L'objectif et le panneau
n'ont pas été modifiés.

## Traces

Micrometer Tracing (Brave) et Zipkin pour gateway, médecin, rendez-vous et facturation. Réglages dans le
config-service : `management.tracing.enabled`, 100 % des requêtes échantillonnées (démo), adresse de Zipkin.
Sans le serveur de configuration, les traces sont désactivées (`management.tracing.enabled: false` en local).

- **HTTP** : l'identifiant de trace passe de la gateway au service appelé, puis aux appels OpenFeign
  (`feign-micrometer`) de rendez-vous vers médecin et patient. Exemple vérifié :
  gateway → `POST /rendezvous` → `GET /medecins/{id}/disponibilites`.
- **Kafka** : le consommateur de facturation crée un span par événement (`observation-enabled`) et reprendrait
  la trace si le message en portait une. Le producteur (Node, kafkajs) n'en envoie pas : la trace s'arrête donc
  à ms-consultation-service.
- **Node et Django ne sont pas tracés** : il faudrait OpenTelemetry et son instrumentation de `fetch`, Express et
  kafkajs, trop de code pour ce projet. Dans Zipkin, l'appel de rendez-vous vers Django apparaît comme un span client
  sans span serveur.

## Mémoire

Mesurée avec `docker stats` après deux passages de `scripts/demo-e2e.sh` : **environ 3,4 Gio pour les 16 conteneurs**.
Le tas des JVM est plafonné à 256 Mo (`JAVA_TOOL_OPTIONS`, ancre `x-jvm` du compose), celui de Kafka à 384 Mo, Zipkin à
192 Mo, et Grafana démarre sans extensions préinstallées. Prévoir au moins 4 Gio pour Docker Desktop.
