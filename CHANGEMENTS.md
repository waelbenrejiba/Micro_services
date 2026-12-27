# Modifications faites dans le code des collègues

Chaque ligne : fichier, raison, personne à prévenir. Aucune API existante n'est modifiée ni supprimée.

## Résumé par collègue (à envoyer tel quel)

### Aziz (api-gateway, discovery-service, ms-medecin-service)

Bonjour Aziz, voici ce que j'ai modifié dans tes services pour l'intégration (détails plus bas dans ce fichier) :
- **api-gateway** : routes `/factures/**` (facturation) et `/auth/register/patient` (inscription patient, avant la
  route médecin qui capte `/auth/**`) ; routes patient en `lb://` ; jetons `refresh` refusés (401) ; configuration
  centralisée (`optional:configserver`, désactivée sans `CONFIG_ENABLED=true`) ; métriques sur le port 8081 non
  publié, traces Zipkin.
- **ms-medecin-service** : comptes `COMPTABLE` et `ADMIN` créés au démarrage depuis des variables d'environnement ;
  `POST /medecins` réservé à `ADMIN` ; `ADMIN` peut modifier les disponibilités de tout médecin ; 7 tests ;
  métriques, traces, configuration centralisée ; section « API médecins » dans le README.
- **discovery-service** : métriques Prometheus.
- Une montée de version Java 25 faite par un outil a été annulée : vous restez en Boot 3.3.5, Cloud 2023.0.3, Java 17.
Aucune route existante n'a changé de comportement, sauf le refus des jetons `refresh`.

### Wael (ms-patient-service, observabilité, frontend)

Bonjour Wael, voici ce que j'ai modifié dans tes parties :
- **ms-patient-service** : inscription dans Eureka une seule fois (`gunicorn.conf.py`, `eureka_inscription.py`) ;
  métriques `django-prometheus` ; README remplacé (il décrivait ms-candidats) ; `Pipfile` et `Pipfile.lock` à jour.
- **Comptes patient** : lien optionnel `compte` vers un `User` Django (migration 0002, les fiches existantes restent
  sans compte, vérifié sans perte de données) ; inscription publique `POST /api/auth/register/patient/` ; 409 si
  l'e-mail existe ou si une fiche identique existe (jamais de rattachement automatique) ; la réception crée le compte
  d'une fiche avec `POST /api/patients/{id}/compte/` ; claims `role` et `patientId` dans les jetons ; un patient ne
  voit que sa fiche et n'écrit rien. 14 tests.
- **Observabilité** : Prometheus, Grafana (tableau « Hôpital ») et Zipkin dans le compose (`observabilite/`).
- **frontend** : extrait de ta branche `frontend` dans `frontend/`, branché au vrai back-end (plus de `demo.ts`),
  rôle lu dans le jeton, pages par rôle, Dockerfile nginx, service sur le port 4200. Ton style visuel est gardé.

### Amal (ms-consultation-service, config-service)

Bonjour Amal, voici ce que j'ai modifié dans tes parties :
- **ms-consultation-service** : MongoDB Atlas remplacé dans le compose par un conteneur local (ton `.env` n'est plus
  lu pour l'URI) ; `.gitignore` et `.dockerignore` remplis ; `GET /consultations/patient/:patientId` ajouté
  (`?patientId=` gardé) ; nouvel essai et disjoncteur `opossum` vers rendez-vous ; métriques `prom-client` ; le rôle
  `PATIENT` est refusé (403) sur toutes les routes, y compris `/consultations/facturation` ; `npm test` avec 9 tests.
- **config-service** (nouveau) : Spring Cloud Config, profil `native`, configuration de la passerelle, de médecin,
  de rendez-vous et de la facturation ; aucun secret dedans.
- Kafka a maintenant un volume et un healthcheck.
Attention : le `.env` de ton dossier contient un vrai mot de passe Atlas ; il n'est pas versionné.

### Salima (ms-rendezvous-service)

Bonjour Salima, voici ce que j'ai modifié dans ton service :
- **Vérification du JWT** (nouveau) : `SecurityConfig` (HS256, `JWT_SECRET`), jetons `refresh` refusés ; santé,
  métriques et Swagger restent libres ; le profil `demo` marche toujours sans jeton.
- **Rôle PATIENT** : il ne gère que ses rendez-vous (403 si le `patientId` est celui d'un autre, 404 pour le
  rendez-vous d'un autre). Les droits du médecin, de la réception et de l'admin ne changent pas.
- **Tests** : aucun supprimé ; ils envoient maintenant un jeton ; 5 tests ajoutés (31 au total).
- Traces Zipkin (propagées par OpenFeign), `JWT_SECRET` dans `docker-compose.integration.yml`.
- Une montée de version Java 25 faite par un outil a été annulée : ton service est revenu à son commit avant le lot 6.
- Proposition non appliquée : pilote PostgreSQL 42.7.15 (failles corrigées), voir « À proposer à Salima ».
Changement visible : sans jeton valide, l'API répond maintenant 401 (avant, elle faisait confiance à la passerelle).

## Décisions prises seul

| Décision | Raison |
|---|---|
| Points de sauvegarde par un 3e script hors du projet, `integration-synchroniser.ps1` (vide la copie sauf `.git`, recopie, contrôles, commit local) | Un fichier supprimé du projet doit aussi disparaître de la branche ; `robocopy /MIR` risquerait de toucher `.git` |
| `integration-pousser.ps1` pousse aussi quand tout est déjà dans des commits locaux | Les points de sauvegarde font des commits locaux avant le push |
| Construction de la copie `integration-git` avec `docker compose -p hopital-integration` | Le compose fixe `name: hopital` : sans `-p`, la construction remplacerait les images de la pile en cours |
| Lot 6 : le compte Django d'un patient a pour `username` son email en minuscules ; à la connexion (`/auth/token/`), un identifiant contenant `@` est mis en minuscules | Email comparé sans tenir compte des majuscules, sans nouveau modèle d'utilisateur |
| Lot 6 : claim `role` = `PATIENT` si le compte est lié à une fiche, sinon `RECEPTIONNISTE` (compte réception et compte technique de rendez-vous) | Seuls ces deux types de comptes existent dans ms-patient-service |
| Lot 6 : rendez-vous ou facture d'un autre patient en 404 (on ne révèle pas qu'il existe) ; `patientId` d'un autre dans le corps ou le filtre en 403 | Règle demandée ; même choix que la facturation |
| Lot 6 : `POST /api/patients/{id}/compte/` réservé à la réception (le patient n'a aucune écriture) | Seule la réception peut rattacher un compte à une fiche existante |
| Lot 7 : le front appelle les chemins de la passerelle tels quels ; nginx et `proxy.conf.json` les transmettent ; les pages ont des chemins qui ne leur ressemblent pas (`/rendez-vous`, `/facturation`, `/equipe`) | Aucune réécriture d'URL à expliquer ; un rechargement de page n'est jamais envoyé à la passerelle |
| Lot 7 : connexion sans `@` envoyée directement à `/auth/token/` | Tous les comptes de ms-medecin-service sont des e-mails : un 401 inutile en moins |
| Lot 7 : pas de renouvellement automatique du jeton ; sur 401, retour à la connexion avec « Session expirée » | Plus simple ; demandé : « 401 (reconnexion) » |
| Lot 7 : créneaux proposés calculés dans le front à partir des disponibilités (mêmes règles que ms-rendezvous-service : 30 min, à l'heure pile ou à la demie) ; un créneau déjà pris est refusé par le serveur (409, message affiché) | Aucune route « créneaux libres » côté serveur, et un patient ne voit pas les rendez-vous des autres |
| Lot 7 : la réception choisit le patient parmi les 100 premières fiches (`page_size=100`) | Limite de pagination du service patient ; notée dans les limites |
| Postman : la requête « Factures du patient » se relance toutes les 3 s (60 s au plus) au lieu d'une seule attente de 3 s | Vérification finale : lancée juste après le test de panne, la collection échouait (passerelle en 500/503 le temps de rafraîchir Eureka) ; aucune assertion retirée |
| Lot 7 : `nginx:1.27-alpine` pour servir le front | Image officielle ; aucune version existante n'est montée |

## Lot 7 : front-end

Le dossier `frontend/` vient de la branche `frontend` (`git -C ms-medecin-service archive origin/frontend`, commit a9991b5), sans modifier aucun dépôt. Style visuel gardé (`styles.css` : quelques classes ajoutées à la fin).

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `frontend/src/app/demo.ts` | Supprimé | Simulait les réponses du serveur | Wael |
| `frontend/src/app/api.ts` | Réécrit : appels à la passerelle (`motDePasse`, `creneau`, `/api/patients/count/` et `total_patients`, `/auth/register/patient`), rôle lu dans le claim `role`, connexion `/auth/login` puis `/auth/token/`, messages d'erreur 401/403/409/503, calcul des créneaux | Brancher le front au vrai back-end | Wael |
| `frontend/src/app/connexion.ts` (nouveau), `frontend/src/app/pages.ts`, `frontend/src/main.ts` | Connexion sans choix manuel du rôle ; inscription médecin avec `code` et sans `prenom` ; pages par rôle (patient, réception, médecin, comptable, administrateur) ; chargement et liste vide | Pages demandées au lot 7 | Wael |
| `frontend/proxy.conf.json` | Chemins de la passerelle vers `http://localhost:8080` (avant : `/api/...` vers les ports 8000 et 8080) | Tout passe par la passerelle | Wael |
| `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.dockerignore` (nouveaux) | Construction Node 22 puis nginx ; rechargement d'une page interne sans 404 ; appels d'API vers `api-gateway` ; healthcheck | Service `frontend` dans le compose | Wael |
| `frontend/.gitignore` | `dist/` ajouté | Fichiers construits | Wael |
| `frontend/README.md` | Remplacé (il décrivait le projet ms-candidats) | — | Wael |
| `docker-compose.yml` | Service `frontend`, port 4200 | — | — |
| `.github/workflows/ci.yml` | Job `frontend` (`npm ci`, `ng build`) avant la construction des images | — | — |
| `docs/captures/` | Une capture par page, prises par le parcours navigateur | Preuve du lot 7 | — |

Limites : le médecin, le comptable et l'administrateur voient l'identifiant du patient, pas son nom (ms-patient-service refuse leurs jetons) ; la connexion d'un patient laisse une ligne 401 dans la console du navigateur (réponse attendue de `/auth/login` avant `/auth/token/`).

## Lot 6 : comptes patient

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `ms-patient-service/patients/models.py` | Champ `compte` : lien optionnel et unique (`OneToOneField`, `null=True`) vers un `User` Django | Un patient peut avoir un compte ; les fiches existantes restent sans compte | Wael |
| `ms-patient-service/patients/migrations/0002_compte_patient.py` (nouveau) | Ajout de la colonne `compte_id` | Vérifié sur la base de démo : 17 fiches avant et après, même empreinte md5 des données, `compte_id` vide partout | Wael |
| `ms-patient-service/patients/comptes.py` (nouveau) | Inscription publique `POST /api/auth/register/patient/` (compte + fiche dans une transaction, validateurs Django, 409 si l'email existe, 409 « adressez-vous à la réception » si une fiche identique existe, jamais de rattachement automatique) ; jeton avec claims `role` et `patientId` (gardés après refresh) ; création d'un compte pour une fiche existante | Comptes patient | Wael |
| `ms-patient-service/patients/views.py` | Un patient ne voit que sa fiche (liste, count, recherche ; fiche d'un autre : 404 ; écritures : 403) ; action `POST /api/patients/{id}/compte/` (réception) | Isolation des patients | Wael |
| `ms-patient-service/patients/serializers.py` | Champ en lecture `a_compte` | La réception voit si une fiche a déjà un compte | Wael |
| `ms-patient-service/config/urls.py`, `config/settings.py` | Route d'inscription ; `SIMPLE_JWT["TOKEN_OBTAIN_SERIALIZER"]` | — | Wael |
| `ms-patient-service/patients/test_comptes.py` (nouveau) | 10 tests, dont patient A contre patient B | — | Wael |
| `api-gateway/src/main/resources/application.yml` | Route `patient-inscription` : `/auth/register/patient` → `lb://ms-patient-service`, `/api/auth/register/patient/` (avec le `/` final exigé par Django), placée avant la route médecin qui capte `/auth/**` | Inscription patient via la passerelle | Aziz, Wael |
| `ms-rendezvous-service/pom.xml` | `spring-boot-starter-oauth2-resource-server` | Vérification du JWT | Salima |
| `ms-rendezvous-service/.../security/SecurityConfig.java` (nouveau) | JWT HS256 obligatoire (`JWT_SECRET`), jetons refresh refusés ; santé, métriques et Swagger libres ; profil `demo` sans jeton | Le service n'en vérifiait aucun | Salima |
| `ms-rendezvous-service/.../security/AccesPatient.java`, `exception/AccesInterditException.java` (nouveaux), `exception/GestionErreurs.java` | Lecture du `patientId` du jeton patient (403 s'il est absent ou invalide) ; réponse 403 | — | Salima |
| `ms-rendezvous-service/.../controller/RendezVousController.java` | Rôle PATIENT : seulement ses rendez-vous (corps ou filtre d'un autre : 403 ; liste limitée aux siens ; rendez-vous d'un autre : 404). Autres rôles inchangés | Comptes patient | Salima |
| `ms-rendezvous-service/src/main/resources/application.yml`, `docker-compose.integration.yml`, `docker-compose.yml` (racine) | `security.jwt.secret: ${JWT_SECRET:...}` ; `JWT_SECRET` dans les deux compose | Même secret que les autres services | Salima |
| `ms-rendezvous-service/src/test/.../RendezVousApiTest.java` | Chaque requête porte un jeton réception ; le test du relais du jeton utilise un jeton valide refusé par le faux service médecin. Aucun test supprimé. 4 tests ajoutés (401 sans jeton ou avec refresh, patient A contre B, patient sans `patientId`) | Les tests appelaient l'API sans jeton | Salima |
| `ms-rendezvous-service/src/test/.../ProfilDemoTest.java` (nouveau) | Le profil `demo` reste utilisable sans jeton | — | Salima |
| `ms-consultation-service/src/routes/consultationRoutes.js` | Rôle PATIENT : 403 sur toutes les routes, y compris `/consultations/facturation` et `/consultations/{id}/facturation` | Ces routes acceptaient tout jeton valide | Amal |
| `ms-consultation-service/test/consultation.test.js` | 1 test : patient refusé sur 10 routes, sans lecture en base | — | Amal |
| `ms-patient-service/README.md`, `ms-rendezvous-service/README.md` | Sections comptes patient et vérification du jeton | Documenter les nouvelles règles | Wael, Salima |
| `scripts/demo-e2e.sh`, `postman/hopital.postman_collection.json` | Inscription et connexion d'un patient, rendez-vous pris par lui, rendez-vous d'un autre en 404, sa facture lisible, paiement refusé (403) | Preuve du lot 6 | — |

`ms-facturation-service` (ma partie) : aucune modification, l'accès du patient à ses factures existait déjà ; vérifié avec un vrai jeton patient à travers la passerelle (`demo-e2e.sh`, étape 6).

## Lot 5 : écarts avec le sujet et le cahier des charges

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `ms-patient-service/gunicorn.conf.py` (nouveau) | Hook `when_ready` : le processus maître lance une fois `eureka_inscription.py` ; `on_exit` l'arrête | Inscription dans Eureka une seule fois malgré les 3 workers ; lu automatiquement par gunicorn, `Dockerfile` et commande inchangés | Wael |
| `ms-patient-service/eureka_inscription.py` (nouveau) | Inscription Eureka (`py-eureka-client`) avec le nom d'hôte `ms-patient-service`, battement 30 s, désinscription sur SIGTERM ; rien si `EUREKA_URL` est absente | Nom d'hôte et non IP : sinon Django répond 400 (`ALLOWED_HOSTS`). Processus à part : pas de `fork()` d'un maître qui a des threads | Wael |
| `ms-patient-service/requirements.txt`, `Pipfile` | `py-eureka-client>=0.13,<0.14` ; `django-prometheus` ajouté aussi au `Pipfile` (oublié au lot 4) | Mêmes paquets dans les deux fichiers | Wael |
| `ms-patient-service/Pipfile.lock` | `pipenv upgrade django-prometheus py-eureka-client` (les autres versions ne changent pas) ; entrée `tzdata` remise telle quelle | pipenv sous Linux retire `tzdata`, nécessaire à Django sous Windows. Vérifié : `pipenv verify` et `pipenv install --deploy` | Wael |
| `ms-patient-service/README.md` | Remplacé (il décrivait le projet ms-candidats) | API, droits, Eureka, métriques, variables, tests | Wael |
| `api-gateway/src/main/resources/application.yml` | Routes `patient-auth` et `patient` : `http://ms-patient-service:8000` → `lb://ms-patient-service` | Passer par Eureka comme les autres services | Aziz, Wael |
| `docker-compose.yml` | `EUREKA_URL` pour `ms-patient-service` | Active l'inscription | — |
| `ms-medecin-service/.../controller/MedecinController.java` | `POST /medecins` (ADMIN : 201, autre rôle : 403, sans jeton : 401 ; `nom` et `specialite` obligatoires : 400) ; `ADMIN` peut modifier les disponibilités de tout médecin | Prévu au cahier des charges | Aziz |
| `ms-medecin-service/pom.xml` | `spring-boot-starter-test` (scope test) | Premiers tests du service | Aziz |
| `ms-medecin-service/src/test/.../MedecinControllerTest.java` (nouveau) | 7 tests : droits de `POST /medecins` et des disponibilités | — | Aziz |
| `ms-medecin-service/README.md` | Section « API médecins » ajoutée à la fin | Documenter les droits | Aziz |
| `ms-consultation-service/src/routes/consultationRoutes.js`, `controllers/consultationController.js` | `GET /consultations/patient/:patientId` (médecin), avant `/:id` ; `GET /consultations?patientId=` gardé, même code | Prévu au cahier des charges | Amal |
| `ms-consultation-service/src/services/rendezvousService.js` | Nouvel essai (3 appels au plus) seulement si la connexion échoue, jamais après le timeout de 2 s ni sur une réponse ; disjoncteur `opossum` (50 % d'échecs sur 30 s, au moins 5 appels, ouvert 10 s) ; seules les pannes le font s'ouvrir, pas un 404 ou 403 | Résilience de l'appel vers rendez-vous | Amal, Salima |
| `ms-consultation-service/src/metrics.js`, `src/app.js` | État du disjoncteur exposé sous `resilience4j_circuitbreaker_state{name="rendezvous"}` | Même nom que les services Spring : visible dans le panneau Grafana existant | Amal |
| `ms-consultation-service/package.json`, `package-lock.json` | `opossum ^10.0.0` ; script `test` : `node --test` (avant : échec volontaire) | `npm test` fonctionne | Amal |
| `ms-consultation-service/test/consultation.test.js` (nouveau) | 8 tests sans base ni Kafka (modèle Mongoose simulé, faux service rendez-vous local) | — | Amal |
| `observabilite/grafana/dashboards/hopital.json`, `observabilite/README.md` | Titre du panneau : « Disjoncteurs (rendez-vous et consultation) » ; requête inchangée | Le panneau montre aussi le disjoncteur de consultation | — |
| `.github/workflows/ci.yml` (nouveau, racine) | Tests des 6 services Java (`mvn -B verify`, JDK 17), consultation (`npm ci`, `npm test`), patient (PostgreSQL en service), puis `docker compose build` | Celui de `ms-rendezvous-service/.github/` n'est jamais exécuté par GitHub (sous-dossier). Il est laissé en place | Salima |
| `README.md` (nouveau, racine), `postman/hopital.postman_collection.json` (nouveau) | Architecture, démarrage, URL, comptes, scénario ; collection Postman du parcours complet (19 requêtes) | Demandé au lot 5 | — |

Limite connue, non traitée (décision) : pas de traces Zipkin pour Node (consultation) ni Django (patient).

Corrections dans `ms-facturation-service` (ma partie, détails dans son README) : une
`DataIntegrityViolationException` qui n'est pas un doublon part directement en DLT ; un événement dont le statut
n'est pas `TERMINEE` part en DLT sans facture. Une panne de base reste réessayée sans limite.

## Lot 2 : intégration de la facturation

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `api-gateway/src/main/resources/application.yml` | Route `facturation` : `/factures/**` vers `lb://ms-facturation-service` | Exposer la facturation via la passerelle | Aziz |
| `api-gateway/src/main/java/tn/hopital/gateway/App.java` | Le décodeur JWT refuse les jetons `token_type=refresh` (401) | Le jeton de rafraîchissement de Django donnait accès à toute l'API | Aziz, Wael |
| `ms-medecin-service/src/main/java/tn/hopital/medecin/ComptesInitiaux.java` (nouveau) | Crée au démarrage un compte `COMPTABLE` et un compte `ADMIN` s'ils n'existent pas | Aucun compte comptable n'était possible ; connexion inchangée par `POST /auth/login` | Aziz |
| `ms-medecin-service/src/main/resources/application.yml` | Bloc `comptes:` lu dans `COMPTABLE_EMAIL`, `COMPTABLE_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (vide : aucun compte) | Idem | Aziz |
| `docker-compose.yml` (racine) | Ajout de `ms-facturation-service` et `facturation-db` | Intégration | Toute l'équipe |
| `docker-compose.yml` (racine) | Kafka : volume `kafka-data` (`KAFKA_LOG_DIRS`), `CLUSTER_ID` fixe, healthcheck | Les événements disparaissaient avec le conteneur | Amal |
| `docker-compose.yml` (racine) | MongoDB Atlas remplacé par le conteneur `consultation-db` (`mongo:8`, volume, healthcheck) ; `MONGO_URI` écrit en dur | Démarrage sans Internet ni mot de passe Atlas ; le `.env` ne peut plus remplacer l'URI | Amal |
| `docker-compose.yml` (racine) | Healthchecks (discovery, médecin, patient, consultation) et `depends_on: condition: service_healthy` | Démarrage dans le bon ordre. Les images `eclipse-temurin:25-jre` n'ont ni curl ni wget : requête HTTP en bash (`/dev/tcp`) ; patient : test de connexion en Python | Toute l'équipe |
| `docker-compose.yml` (racine) | Variables `COMPTABLE_*` et `ADMIN_*` pour ms-medecin-service, avec mots de passe de démo | Comptes de démonstration | Aziz |
| `ms-consultation-service/.gitignore` (était vide) | `node_modules/`, `.env` | Ne pas versionner le mot de passe Atlas ni les dépendances | Amal |
| `ms-consultation-service/.dockerignore` (était vide) | `node_modules`, `.env` | Le `.env` partait dans le contexte de build Docker | Amal |
| `ms-consultation-service/.env.example` (nouveau) | Variables sans secret, MongoDB local | Lancer le service hors Docker | Amal |
| `.gitignore` racine (était vide), `.env.example` racine (nouveau) | `.env`, `node_modules/`, `target/`... ; variables sans secret | Secrets hors du dépôt | Toute l'équipe |

Fichiers nouveaux qui ne touchent pas au code des collègues : `ms-facturation-service/`, `scripts/demo-e2e.sh`.

## Lot 4 : observabilité (partie de Wael)

Nouveaux fichiers : `observabilite/` (configuration Prometheus, provisioning et tableau de bord Grafana, README).

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `api-gateway/pom.xml` | actuator, `micrometer-registry-prometheus`, `micrometer-tracing-bridge-brave`, `zipkin-reporter-brave` (versions de Boot 3.3.5) | Métriques et traces | Aziz |
| `api-gateway/src/main/resources/application.yml` | `management.server.port: 8081` (non publié), exposition `health,prometheus`, `management.tracing.enabled: false` en local | Métriques hors du port 8080 ; traces activées par le config-service | Aziz |
| `api-gateway/src/main/java/tn/hopital/gateway/App.java` | `/actuator/health` et `/actuator/prometheus` en accès libre (ils n'existent que sur le port 8081 ; sur 8080 : 404, vérifié) | Lecture par Prometheus | Aziz |
| `ms-medecin-service/pom.xml` | `micrometer-registry-prometheus`, tracing Brave + Zipkin | Métriques et traces | Aziz |
| `ms-medecin-service/.../SecurityConfig.java` | `/actuator/prometheus` en accès libre | Lecture par Prometheus (port 8082 non publié) | Aziz |
| `ms-medecin-service/src/main/resources/application.yml` | Exposition `health,prometheus`, `management.tracing.enabled: false` en local | Idem | Aziz |
| `discovery-service/pom.xml`, `discovery-service/src/main/resources/application.yml` | actuator + `micrometer-registry-prometheus`, exposition `health,prometheus` | Discovery visible dans Prometheus | Aziz |
| `ms-rendezvous-service/pom.xml` | `micrometer-tracing-bridge-brave`, `zipkin-reporter-brave`, `feign-micrometer` | Traces, propagées aux appels OpenFeign | Salima |
| `ms-rendezvous-service/src/main/resources/application.yml` | `management.tracing.enabled: false` en local (activé par le config-service) | Pas d'envoi vers un Zipkin absent en démo autonome | Salima |
| `ms-consultation-service/package.json`, `package-lock.json` | `prom-client` ^15.1.3 | Métriques Node | Amal |
| `ms-consultation-service/src/metrics.js` (nouveau), `src/app.js` | Histogramme `http_server_requests_seconds` (même nom que Micrometer) et `GET /metrics` | Idem | Amal |
| `ms-patient-service/requirements.txt` | `django-prometheus>=2.3,<3.0` | Métriques Django. **`Pipfile` / `Pipfile.lock` non mis à jour** (le Dockerfile utilise `requirements.txt`) | Wael |
| `ms-patient-service/config/settings.py`, `config/urls.py` | App et middlewares `django_prometheus`, route `/metrics` | Idem | Wael |
| `docker-compose.yml` (racine) | `prometheus`, `grafana` (mot de passe `GRAFANA_ADMIN_PASSWORD`), `zipkin` ; `PROMETHEUS_MULTIPROC_DIR` et son nettoyage avant gunicorn pour ms-patient-service | Observabilité ; métriques justes avec 3 workers | Wael |
| `docker-compose.yml` (racine) | `JAVA_TOOL_OPTIONS: -XX:+UseSerialGC -Xms64m -Xmx256m` (6 services Java), `KAFKA_HEAP_OPTS`, Grafana sans extensions préinstallées | Mémoire totale : 4,3 → 3,4 Gio (mesuré) | Toute l'équipe |
| `config-service/.../configurations/application.yml` | Histogrammes HTTP, tracing activé, échantillonnage 100 %, adresse Zipkin | Réglages communs centralisés | Amal |
| `config-service/.../configurations/ms-facturation-service.yml` | `spring.kafka.listener.observation-enabled: true` | Span par événement Kafka | — |
| `.env.example` | `GRAFANA_ADMIN_PASSWORD` (valeur de démo) | Mot de passe Grafana par variable | — |

## Avant le lot 4

- `ms-facturation-service/pom.xml` : `<postgresql.version>42.7.15</postgresql.version>` (Boot 3.5.16 fournissait
  42.7.11, vérifié avec `mvn dependency:tree`). D'abord épinglé en 42.7.12, puis passé en 42.7.15 après la
  validation du lot 4.
- `.github/modernize/` supprimé (uniquement journaux, hooks et télémétrie de l'extension VS Code « app modernization » ;
  aucune référence ailleurs).
- Tests Maven lancés dans `maven:3.9-eclipse-temurin-17` avec le volume `hopital-maven-cache` (commande dans
  `ms-facturation-service/README.md`), à cause de l'erreur PKIX du JDK local. La vérification TLS n'est pas désactivée.

### À proposer à Salima (non appliqué)

Ligne à ajouter dans `<properties>` de `ms-rendezvous-service/pom.xml` :

```xml
<!-- Boot 3.5.16 fournit 42.7.11, touchée par plusieurs failles corrigées au plus tard en 42.7.15 -->
<postgresql.version>42.7.15</postgresql.version>
```

Failles corrigées en passant de 42.7.11 à 42.7.15 :

- 42.7.12 : **CVE-2026-54291** (rétrogradation du *channel binding* SCRAM).
- 42.7.14 : **CVE-2026-107314** (`requireAuth` non appliqué) et **CVE-2026-107315** (octets de remplissage).
- 42.7.15 : **CVE-2026-134841 à CVE-2026-134848**, entre autres l'analyse des échappements JDBC, le mode
  `preferQueryMode=simple`, la fermeture de connexion après une exception, la résolution des types et la
  validation de la propriété `ssl`.

Changement de comportement à connaître : une valeur de `ssl` autre que `true`, `false` ou vide est maintenant
refusée. Nos URL JDBC n'utilisent pas `ssl`, donc rien à changer.

Sources : notes de version officielles https://jdbc.postgresql.org/changelogs/2026-11-23-42.7.15-release/
et page de sécurité https://jdbc.postgresql.org/security/

## Lot 3 : configuration centralisée

Nouveau service `config-service/` (partie d'Amal) : Spring Cloud Config Server, port 8888, profil `native`.

| Fichier | Modification | Raison | À prévenir |
|---|---|---|---|
| `api-gateway/pom.xml`, `ms-medecin-service/pom.xml` | Dépendance `spring-cloud-starter-config` (version donnée par leur Spring Cloud 2023.0.3, aucune montée de version) | Lire la configuration centralisée | Aziz |
| `api-gateway/src/main/resources/application.yml`, `ms-medecin-service/src/main/resources/application.yml` | `spring.config.import: optional:configserver:...` et `spring.cloud.config.enabled: ${CONFIG_ENABLED:false}` (même mécanisme que ms-rendezvous-service) | Idem ; sans `CONFIG_ENABLED=true`, rien ne change | Aziz |
| `docker-compose.yml` (racine) | Service `config-service` ; `CONFIG_ENABLED=true` et `CONFIG_SERVER_URL` pour gateway, médecin, rendez-vous, facturation ; `depends_on` sur son healthcheck | Branchement | Toute l'équipe |
| `docker-compose.yml` (racine) | `TARIF_CONSULTATION` retiré de ms-facturation-service | Le tarif vient du serveur de configuration | — |
| `.env.example` | Ligne `TARIF_CONSULTATION` remplacée par un renvoi vers le config-service | Idem | — |

ms-rendezvous-service n'est pas modifié : il était déjà prêt (`CONFIG_ENABLED`, `CONFIG_SERVER_URL`).
Django et Node restent sur des variables d'environnement (écrit dans `config-service/README.md`).

## Annulation de la montée de version Java 25 (décision du 27/12/2026)

Le 27/12/2026 à 14:48, un outil de modernisation (`.github/modernize/java-upgrade/`) avait modifié sans commit
les services Java. Ses changements ont été annulés ligne par ligne (aucun fichier restauré en entier, aucun
`git checkout`), en gardant les modifications du lot 2. Vérifié par comparaison avec les versions commitées.

| Fichier | Valeur de l'outil | Remis à |
|---|---|---|
| `api-gateway/pom.xml`, `discovery-service/pom.xml`, `ms-medecin-service/pom.xml` | Boot 3.5.16, Cloud 2025.0.3, Java 25 | Boot 3.3.5, Cloud 2023.0.3, Java 17 |
| `api-gateway/Dockerfile`, `discovery-service/Dockerfile`, `ms-medecin-service/Dockerfile` | `maven:3.9-eclipse-temurin-25`, `eclipse-temurin:25-jre` | `...-17`, `eclipse-temurin:17-jre` |
| `ms-rendezvous-service/pom.xml` | Java 25, pilote `postgresql` épinglé en 42.7.12 | Java 17, version gérée par Boot 3.5.16 |
| `ms-rendezvous-service/Dockerfile` | images Java 25 | `maven:3.9-eclipse-temurin-21`, `eclipse-temurin:21-jre-alpine` |
| `ms-rendezvous-service/.github/workflows/ci.yml` | `java-version: 25` | `21` |
| `ms-rendezvous-service/README.md` | « JDK 25 » | « JDK 17+ » |

`ms-rendezvous-service` est revenu exactement à son commit (`git diff` vide). À prévenir : Aziz (gateway, discovery,
médecin), Salima (rendez-vous).

**Point d'attention pour Salima :** l'outil avait épinglé `postgresql` 42.7.12 pour corriger une faille signalée
(rétrogradation du *channel binding*). Cet épinglage est annulé comme demandé ; voir la ligne proposée plus haut
(« À proposer à Salima »).

Non annulé car hors de l'outil : la suppression des BOM UTF-8 en tête de plusieurs fichiers (déjà présente dans les
dossiers copiés, y compris des fichiers Java que l'outil n'a pas touchés) et les routes `patient-auth`, `patient`,
`rendezvous`, `consultation` de la gateway, présentes avant ma session.

Le dossier `.github/modernize/` (journaux de l'outil) a été supprimé avant le lot 4.

## Vérifications ajoutées

- `ms-facturation-service/src/test/java/com/hopital/facturation/TraitementSimultaneTest.java` : le même événement
  traité deux fois en même temps (consommateur Kafka + second consommateur) ; une seule facture, aucune erreur,
  rien en DLT. La violation d'unicité est réellement levée par la base puis rattrapée.
- Persistance de Kafka dans le compose racine : conteneur supprimé puis recréé avec le même volume, l'événement
  publié avant est traité.

## Vérification finale (28/12/2026, depuis zéro)

| Vérification | Résultat |
|---|---|
| Pile arrêtée, volumes du projet `hopital` seulement supprimés (8), `docker compose build --no-cache`, `up -d` | 9 images construites ; 16 conteneurs `healthy` en moins de 2 minutes (`api-gateway` n'a pas de healthcheck) |
| Tests | config 2, médecin 7, rendez-vous 31, facturation 25 (Maven dans `maven:3.9-eclipse-temurin-17`), consultation 9 (`npm test`), patient 14 (PostgreSQL 17) : 88 tests, 0 échec |
| `scripts/demo-e2e.sh` | 2 passages de suite réussis, 36 contrôles chacun, test de panne compris |
| Newman | Premier essai : 9 assertions en échec juste après le test de panne (cause et correction dans « Décisions prises seul ») ; après correction, relancé juste après un redémarrage de la facturation : 32 assertions, 0 échec |
| Parcours navigateur (Playwright) | 5 rôles, 35 contrôles, 14 captures ; aucune erreur JavaScript ; seules lignes de la console : 3 « 401 » attendus de `/auth/login` (connexion patient) |
| Eureka | 6 applications (passerelle et 5 services métier), une instance UP chacune |
| Prometheus | 8 cibles sur 8 UP |
| Grafana | 6 panneaux sur 6 avec des données |

À signaler à Wael (non corrigé, code antérieur) : `pyflakes` trouve deux imports inutilisés, `datetime.date` dans
`patients/tests.py` et `rest_framework.status` dans `patients/views.py`.

À signaler à Aziz : juste après le redémarrage d'un service, la passerelle répond 500 (« Connection refused ») tant
que son cache Eureka pointe vers l'ancienne instance (environ 30 s).
