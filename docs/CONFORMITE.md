# Conformité aux exigences

État au 28/12/2026. **Fait** : en place et vérifié en l'exécutant. **Partiel** : en place avec un écart, décrit.
**Non fait** : absent.

Le cahier des charges complet n'est pas dans le dépôt. La seconde partie reprend les points du cahier des charges
cités dans les consignes du projet.

## Exigences du professeur

| Exigence | État | Où le voir | Écart |
|---|---|---|---|
| Un microservice par étudiant | Fait | README racine, tableau des services : patient (Wael), médecin (Aziz), rendez-vous (Salima), consultation (Amal), facturation (Dhia Kort) | Aziz et Amal ont aussi l'infrastructure (passerelle, Eureka, configuration), Wael l'observabilité et le frontend |
| Une base par microservice | Fait | `docker-compose.yml` : `patient-db`, `rendezvous-db`, `facturation-db` (PostgreSQL), `consultation-db` (MongoDB), H2 en fichier pour médecin | H2 pour médecin : base embarquée, pas un conteneur à part |
| API REST | Fait | README de chaque service ; Swagger pour rendez-vous, facturation et patient ; `postman/hopital.postman_collection.json` | — |
| Eureka | Fait | http://localhost:8761 : patient, médecin, rendez-vous, consultation, facturation et passerelle, une instance chacun | `config-service` volontairement hors d'Eureka (adresse fixe, démarré avant les autres) |
| Passerelle avec sécurité | Fait | `api-gateway` : routes `lb://`, JWT HS256 vérifié, jetons `refresh` refusés, routes `/auth/**` libres | — |
| Communication REST | Fait | rendez-vous → patient et médecin (OpenFeign) ; consultation → rendez-vous (HTTP) | — |
| Communication par événements | Fait | consultation publie `consultation-terminee` dans Kafka ; la facturation crée la facture (`scripts/demo-e2e.sh`, étapes 4 à 6) | — |
| Résilience | Fait | Disjoncteurs Resilience4j (rendez-vous) et opossum (consultation), nouvel essai, timeouts ; facturation : essais sans limite si la base tombe, DLT pour les messages invalides ; test de panne dans `demo-e2e.sh` (étape 8) | — |
| Docker et Docker Compose | Fait | Un `Dockerfile` par service ; `docker compose up -d --build` démarre 17 conteneurs, healthchecks et `depends_on: service_healthy` | `api-gateway` sans healthcheck (elle démarre après Eureka et la configuration) |
| Front-end | Fait | http://localhost:4200, `frontend/README.md`, `docs/captures/` (14 pages, 5 rôles) | Le médecin, le comptable et l'administrateur voient l'identifiant du patient, pas son nom (le service patient refuse leurs jetons) |
| Monitoring | Partiel | Prometheus (http://localhost:9090, toutes les cibles UP), Grafana (tableau « Hôpital »), Zipkin | Traces seulement pour les services Java : rien pour Node (consultation) ni Django (patient) |
| JWT | Fait | Jetons émis par médecin (`/auth/login`) et patient (`/auth/token/`), même clé `JWT_SECRET` ; claims `role`, `medecinId`, `patientId` ; vérifiés par la passerelle, rendez-vous, consultation, médecin et facturation | Pas de renouvellement automatique dans le frontend |
| Patterns avancés | Fait | Passerelle, découverte de services, base par service, configuration centralisée, disjoncteur, nouvel essai, consommateur idempotent, file de messages en échec (DLT), renvoi des événements non confirmés (consultation, toutes les 30 s) | Pas de saga ni de CQRS (non demandés) |
| Configuration centralisée | Fait | `config-service` (Spring Cloud Config, profil `native`) : passerelle, médecin, rendez-vous, facturation | Django et Node restent sur des variables d'environnement (choix documenté) |
| CI | Partiel | `.github/workflows/ci.yml` : tests des services Java, Node et Django, construction du frontend, puis des images | Toutes les commandes ont tourné en local ; le workflow n'a pas encore tourné sur GitHub (rien n'est poussé) |

## Points du cahier des charges (repris dans les consignes)

| Point | État | Où le voir | Écart |
|---|---|---|---|
| Le patient prend et suit lui-même ses rendez-vous | Fait | Inscription `POST /auth/register/patient`, page « Mes rendez-vous » (choisir, reporter, annuler) | — |
| Un patient ne voit que ses données | Fait | Tests « patient A / patient B » dans patient, rendez-vous, consultation et facturation ; `demo-e2e.sh` étape 3 et 6 | — |
| Aucune donnée médicale pour le patient | Fait | Consultation : rôle PATIENT refusé (403) sur toutes les routes | — |
| Historique des consultations d'un patient | Fait | `GET /consultations/patient/{patientId}` ; page « Consultations » du médecin | — |
| Facturation sans appel synchrone (pas de Feign) | Fait | La facture naît seulement de l'événement Kafka ; aucun client HTTP dans ms-facturation-service | — |
| Comptable et administrateur | Fait | Comptes créés au démarrage par ms-medecin-service (variables d'environnement) ; pages « Factures » et « Médecins » | — |
| L'administrateur ajoute des médecins | Fait | `POST /medecins` (ADMIN 201, autre rôle 403) ; page « Médecins » | — |
| Démarrage complet sans Internet, hors téléchargement des images et dépendances | Partiel | `docker compose up -d --build` | Le frontend charge sa police depuis Google Fonts (police par défaut sans Internet) |
| Aucun secret réel dans les fichiers versionnés | Fait | `.env` jamais versionné, `.env.example` sans secret ; contrôles des scripts `integration-*.ps1` | — |

## Preuves

| Vérification | Résultat |
|---|---|
| Tests des services | config 2, médecin 7, rendez-vous 31, facturation 25, consultation 9, patient 14 : tous passent |
| `scripts/demo-e2e.sh` | Réussi deux fois de suite (36 contrôles, test de panne compris) |
| Newman (collection Postman) | 26 requêtes, 32 assertions, 0 échec |
| Parcours navigateur (Playwright) | 5 rôles, 14 captures, aucune erreur JavaScript |
| Migration du compte patient | 17 fiches avant et après, données identiques (empreinte md5), aucune perte |

Résultats de la vérification finale depuis zéro (volumes supprimés, images reconstruites) : voir la fin de
`CHANGEMENTS.md`, section « Vérification finale ».
