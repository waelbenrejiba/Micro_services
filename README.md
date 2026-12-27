# Système de gestion hospitalière : microservices

Projet universitaire. Patients, médecins, rendez-vous, consultations et facturation, chacun dans son propre
microservice, derrière une passerelle unique.

## Architecture

```mermaid
flowchart LR
    nav([navigateur]) -->|:4200| front[frontend<br/>Angular + nginx]
    front -->|API| gw
    client([Postman]) -->|:8080| gw[api-gateway<br/>Spring Cloud Gateway]

    subgraph infra [Infrastructure]
        eureka[discovery-service<br/>Eureka]
        config[config-service<br/>Spring Cloud Config]
    end
    gw -.-> eureka

    gw -->|lb://| patient[ms-patient-service<br/>Django]
    gw -->|lb://| medecin[ms-medecin-service<br/>Spring Boot]
    gw -->|lb://| rdv[ms-rendezvous-service<br/>Spring Boot]
    gw -->|lb://| consult[ms-consultation-service<br/>Node.js]
    gw -->|lb://| fact[ms-facturation-service<br/>Spring Boot]

    rdv -->|OpenFeign + disjoncteur| patient
    rdv -->|OpenFeign + disjoncteur| medecin
    consult -->|HTTP + nouvel essai + disjoncteur| rdv
    consult -->|topic consultation-terminee| kafka[(Kafka)]
    kafka --> fact

    patient --- pdb[(PostgreSQL)]
    medecin --- h2[(H2)]
    rdv --- rdb[(PostgreSQL)]
    consult --- mdb[(MongoDB)]
    fact --- fdb[(PostgreSQL)]
```

Tous les services s'inscrivent dans Eureka. La passerelle les y trouve (`lb://`). La passerelle, médecin, rendez-vous
et facturation lisent leur configuration dans `config-service` (ils démarrent aussi sans lui).

| Service | Technologie | Port interne | Base | Responsable |
|---|---|---|---|---|
| `frontend` | Angular 19, servi par nginx | 4200 (80 dans le conteneur) | — | Wael (branche `frontend`) |
| `api-gateway` | Spring Cloud Gateway | 8080 (métriques : 8081, non publié) | — | Aziz |
| `discovery-service` | Eureka | 8761 | — | Aziz |
| `config-service` | Spring Cloud Config (profil `native`) | 8888 | — | Amal |
| `ms-patient-service` | Django REST Framework | 8000 | PostgreSQL | Wael |
| `ms-medecin-service` | Spring Boot | 8082 | H2 (fichier) | Aziz |
| `ms-rendezvous-service` | Spring Boot | 8083 | PostgreSQL | Salima |
| `ms-consultation-service` | Node.js (Express) | 8084 | MongoDB | Amal |
| `ms-facturation-service` | Spring Boot | 8085 | PostgreSQL | Dhia Kort |

Clôture d'une consultation : le service consultation publie un événement sur le topic Kafka
`consultation-terminee`. La facturation le lit et crée la facture (une seule, même si l'événement arrive deux fois).
Si la facturation est arrêtée, Kafka garde l'événement et la facture est créée au redémarrage.

## Démarrer

Docker Desktop avec au moins 4 Go de mémoire (la pile complète en utilise environ 3,4 Go).

```bash
docker compose up --build
```

Compter 2 à 3 minutes au premier lancement. Tous les services sont prêts quand ils apparaissent dans Eureka
(http://localhost:8761).

Sans fichier `.env`, les valeurs de démonstration sont utilisées. Pour les changer : copier `.env.example` en `.env`
(ce fichier n'est jamais versionné).

## URL

| Outil | URL |
|---|---|
| Portail web (frontend) | http://localhost:4200 |
| Passerelle (toutes les API) | http://localhost:8080 |
| Eureka | http://localhost:8761 |
| Serveur de configuration | http://localhost:8888/ms-facturation-service/default |
| Grafana (tableau de bord « Hôpital ») | http://localhost:3000 |
| Prometheus | http://localhost:9090 |
| Zipkin (traces) | http://localhost:9411 |

Routes de la passerelle :

| Chemin | Service |
|---|---|
| `/auth/token/**` | patient (jeton de la réception ou d'un patient) |
| `/auth/register/patient` | patient (inscription publique d'un patient) |
| `/api/patients/**` | patient |
| `/auth/**`, `/medecins/**` | médecin (inscription, connexion, comptes) |
| `/rendezvous/**` | rendez-vous |
| `/consultations/**` | consultation |
| `/factures/**` | facturation |

## Comptes de démonstration

| Rôle | Connexion | Identifiants |
|---|---|---|
| Réception | `POST /auth/token/` | `reception` / `reception-demo-2026` |
| Comptable | `POST /auth/login` | `comptable@hopital.tn` / `comptable-demo-2026` |
| Administrateur | `POST /auth/login` | `admin@hopital.tn` / `admin-demo-2026` |
| Médecin | `POST /auth/register/medecin` puis `POST /auth/login` | compte à créer, code d'inscription `MED-2026` |
| Patient | `POST /auth/register/patient` puis `POST /auth/token/` (`username` = email) | compte à créer ; une fiche déjà créée par la réception reçoit son compte par `POST /api/patients/{id}/compte/` |
| Grafana | http://localhost:3000 | `admin` / `grafana-demo-2026` |

Valeurs de démonstration uniquement : à changer dans `.env` en dehors d'une démo.

## Scénario de démonstration

Automatique : `bash scripts/demo-e2e.sh` (bash, curl, python 3). Le script s'arrête à la première erreur.

À la main : importer `postman/hopital.postman_collection.json` dans Postman, puis lancer la collection
(Run collection) dans l'ordre :

1. **Médecin** : inscription, connexion, disponibilités du lendemain.
2. **Réception** : connexion, fiche patient, rendez-vous le lendemain à 9 h.
3. **Consultation** : création par le médecin, historique du patient, clôture (événement Kafka).
4. **Facturation** : le comptable voit la facture du patient, la paie (200), un second paiement est refusé (409).
5. **Administration** : l'administrateur ajoute un médecin (201), un médecin ne le peut pas (403).
6. **Contrôles d'accès** : sans jeton 401, jeton de rafraîchissement 401, médecin sur les factures 403.
7. **Compte patient** : inscription, connexion, il ne voit que sa fiche ; rendez-vous d'un autre 404,
   factures d'un autre 403, paiement 403, consultations 403.

`scripts/demo-e2e.sh` va plus loin : le patient prend lui-même un rendez-vous, et après la consultation
il lit sa facture mais ne peut pas la payer (403).

Pour la résilience, `scripts/demo-e2e.sh` arrête aussi la facturation pendant la clôture d'une consultation :
la facture est créée après le redémarrage. Dans Grafana, un service arrêté passe à DOWN, et le panneau
« Disjoncteurs » montre un disjoncteur ouvert quand rendez-vous est arrêté.

## Tests

| Service | Commande | Tests |
|---|---|---|
| Services Java | `mvn -B verify` dans le dossier du service | config 2, médecin 7, rendez-vous 31, facturation 25 |
| `ms-consultation-service` | `npm ci` puis `npm test` (sans base ni Kafka) | 9 |
| `ms-patient-service` | `python manage.py test` (PostgreSQL nécessaire) | 14 |

`discovery-service` et `api-gateway` n'ont pas de tests : `mvn -B verify` vérifie seulement leur compilation.

Si Maven échoue avec une erreur PKIX (certificat), lancer les tests dans un conteneur, sans désactiver la
vérification TLS :

```bash
docker run --rm -v "${PWD}:/app" -v hopital-maven-cache:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B verify
```

Intégration continue : `.github/workflows/ci.yml` lance ces tests à chaque push, puis `docker compose build`.

## Documentation

- Chaque service a son `README.md`.
- `observabilite/README.md` : métriques, tableau de bord, traces, mémoire.
- `CHANGEMENTS.md` : modifications faites dans le code d'un collègue, avec la raison et le responsable.

## Limites connues

- Traces Zipkin seulement pour les services Java. Rien pour Node (consultation) ni Django (patient) : la trace d'une
  clôture s'arrête au service consultation et ne suit pas l'événement Kafka jusqu'à la facturation.
- La première requête après le démarrage d'un service Java prend environ 0,6 s ; les suivantes, quelques
  dizaines de millisecondes.
- Frontend : ms-patient-service n'accepte que ses propres jetons ; le médecin, le comptable et l'administrateur
  voient donc l'identifiant du patient, pas son nom. Les jetons ne sont pas renouvelés (reconnexion à l'expiration).
  Voir `frontend/README.md`.
