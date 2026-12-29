# Système hospitalier en microservices

| Service | Techno | Base |
|---|---|---|
| discovery-service (Eureka), api-gateway | Spring Cloud | - |
| ms-medecin-service (authentification incluse) | Spring Boot | H2 |
| ms-patient-service | Django | PostgreSQL |
| ms-rendezvous-service | Spring Boot (retry, circuit breaker) | PostgreSQL |
| ms-consultation-service | Node.js, producteur Kafka | MongoDB |
| ms-facturation-service | Spring Boot, consommateur Kafka | PostgreSQL |
| frontend | Angular + nginx | - |

## Lancer
    sh generate-env.sh
    docker compose up --build

Application : http://localhost:4200 - API : http://localhost:8080 - Grafana : http://localhost:3000
(source de données à ajouter : http://prometheus:9090).

Comptes : admin@hopital.tn, comptable@hopital.tn, reception@hopital.tn (mot de passe : ADMIN_PASSWORD du .env).
L'inscription médecin demande MEDECIN_CODE (dans .env).

## Jeton
POST /auth/login {email, motDePasse} puis en-tête `Authorization: Bearer <token>`.

## Limites connues
- HTTP seulement : mettre un proxy TLS devant avant toute mise en ligne.
- Secret JWT partagé (HS256) ; en production, préférer RS256 ou un serveur OAuth2.
- Kafka et Eureka sans authentification, réseau Docker interne.
- Pas de Config Server ni d'écrans rendez-vous, consultations et factures.
- Données de santé : chiffrement et journal d'accès à ajouter.
