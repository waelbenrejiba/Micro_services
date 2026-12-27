# ms-facturation-service

Crée une facture à la fin de chaque consultation et enregistre son paiement.
Spring Boot 3.5, Spring Kafka, Spring Security (JWT HS256), PostgreSQL (`facturation_db`), port **8085**.

Aucun appel HTTP vers les autres services : tout arrive par l'événement Kafka `consultation-terminee`,
publié par ms-consultation-service. Il n'y a pas de POST : une facture naît uniquement de cet événement.

## Lancer seul (démo)

Seul Docker est nécessaire. Le service tourne avec sa base et Kafka, sans Eureka ni passerelle.

```bash
docker compose up --build
```

- Swagger : http://localhost:8085/swagger-ui.html (bouton *Authorize* pour coller un jeton)
- Santé : http://localhost:8085/actuator/health
- Métriques : http://localhost:8085/actuator/prometheus

Lancer les tests (base H2 et Kafka embarqué, aucun conteneur de service nécessaire) :

```bash
mvn test        # avec JDK 17 ou plus et Maven installés
```

Sans JDK local, ou si Maven échoue en `PKIX path building failed` (certificats du JDK local), lancer Maven dans
un conteneur Java 17. Le volume `hopital-maven-cache` garde les dépendances d'une fois sur l'autre ; la
vérification TLS reste active.

```bash
# Linux, macOS, PowerShell (dans le dossier du service)
docker run --rm -v "${PWD}:/app" -v hopital-maven-cache:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B test
# Git Bash sous Windows
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/app" -v hopital-maven-cache:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B test
```

La même commande marche dans `ms-rendezvous-service`, `config-service`, `api-gateway`, `ms-medecin-service`
et `discovery-service`.

### Publier un événement de test

```bash
echo '67a1f0c2e4b0a1b2c3d4e5f6|{"consultationId":"67a1f0c2e4b0a1b2c3d4e5f6","rendezVousId":12,"patientId":"11111111-1111-1111-1111-111111111111","medecinId":1,"statut":"TERMINEE","dateFin":"2027-01-11T09:30:00.000Z"}' \
  | docker compose exec -T kafka /opt/kafka/bin/kafka-console-producer.sh \
      --bootstrap-server localhost:9092 --topic consultation-terminee \
      --property parse.key=true --property 'key.separator=|'
```

Sous Git Bash (Windows), mettre `MSYS_NO_PATHCONV=1` devant `docker compose exec`, sinon le chemin `/opt/...` est réécrit.

Lire le topic des messages rejetés :

```bash
docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 \
  --topic consultation-terminee-dlt --from-beginning --property print.key=true
```

### Obtenir un jeton de démo

Seul, le service n'a pas de serveur de connexion. `demo/jeton.py` (Python 3.10+, sans bibliothèque) signe
un jeton avec la clé de développement du compose (ou `JWT_SECRET` s'il est défini) :

```bash
JETON=$(python demo/jeton.py COMPTABLE)
curl -H "Authorization: Bearer $JETON" http://localhost:8085/factures
curl -X PUT -H "Authorization: Bearer $JETON" -H "Content-Type: application/json" \
     -d '{"modePaiement":"CARTE"}' http://localhost:8085/factures/1/paiement

# patient : ne voit que ses propres factures
python demo/jeton.py PATIENT 11111111-1111-1111-1111-111111111111
```

Dans le projet complet, le jeton du comptable vient de `POST /auth/login` (ms-medecin-service),
avec le compte créé par `COMPTABLE_EMAIL` et `COMPTABLE_PASSWORD`.

## API

| Méthode | URL | Rôle | Réponses |
|---|---|---|---|
| GET | `/factures/{id}` | Consulter une facture | 200, 401, 403, 404 |
| GET | `/factures?statut=NON_PAYEE` | Lister, plus récentes d'abord (filtre optionnel `NON_PAYEE` / `PAYEE`) | 200, 400, 401, 403 |
| GET | `/factures/patient/{patientId}` | Factures d'un patient (liste vide possible) | 200, 400, 401, 403 |
| PUT | `/factures/{id}/paiement` | Payer. Corps optionnel `{"modePaiement":"CARTE"}` | 200, 400, 401, 403, 404, 409 |

`modePaiement` : `ESPECES`, `CARTE`, `CHEQUE` ou `VIREMENT` (absent : laissé vide).

Exemple de facture :

```json
{ "id": 1, "consultationId": "67a1f0c2e4b0a1b2c3d4e5f6", "rendezVousId": 12,
  "patientId": "11111111-1111-1111-1111-111111111111", "medecinId": 1, "montant": 60.000,
  "statut": "NON_PAYEE", "dateEmission": "2027-01-11T09:30:01", "datePaiement": null, "modePaiement": null }
```

Erreurs au format `ProblemDetail` (RFC 9457) : `{"status":409,"detail":"La facture 1 est déjà payée", ...}`.

## Sécurité

Jeton `Authorization: Bearer ...` signé en HS256 avec `JWT_SECRET`. Le rôle est lu dans le claim `role`.

| Rôle | Droits |
|---|---|
| `COMPTABLE`, `ADMIN` | tout `/factures/**` |
| `PATIENT` | lecture de **ses** factures (claim `patientId`) : la liste est filtrée, la facture d'un autre renvoie 404, `/factures/patient/{autre}` renvoie 403, le paiement renvoie 403. Sans `patientId` valide : 403 |
| autres (`MEDECIN`, réception sans `role`) | 403 |

Sans jeton ou jeton invalide : 401. Les jetons `token_type=refresh` de ms-patient-service sont refusés (401).
Libres : `/actuator/health`, `/actuator/prometheus`, Swagger.

## Consommateur Kafka

- Topic `consultation-terminee`, groupe `ms-facturation-service`, lecture depuis le début (`earliest`) pour un nouveau groupe.
- JSON brut, sans en-tête de type Java : le type cible est fixé dans `application.yml`. Champs inconnus ignorés.
- L'offset n'est validé qu'après l'enregistrement de la facture (`ack-mode: record`).
- **Idempotent** : un événement reçu deux fois donne une seule facture. Le service vérifie d'abord si la consultation
  est déjà facturée ; en cas de traitements simultanés, la contrainte unique sur `consultation_id` tranche, et la
  violation est rattrapée après l'annulation de la transaction de `saveAndFlush`.
- **Message invalide** (JSON illisible, `patientId` qui n'est pas un UUID, champ obligatoire absent, `statut`
  autre que `TERMINEE`) : envoyé directement dans `consultation-terminee-dlt`, sans nouvel essai et sans facture ;
  le message suivant est traité.
- **Donnée refusée par la base** (par exemple un `consultationId` de plus de 64 caractères) :
  `DataIntegrityViolationException` qui n'est pas un doublon. Erreur définitive : DLT direct, le message suivant
  est traité. L'en-tête `kafka_dlt-exception-cause-fqcn` du message en DLT donne la cause.
- **Panne temporaire** (base arrêtée) : nouvel essai après 1 s, 2 s, 4 s... puis toutes les 30 s, sans limite.
  L'événement n'est ni perdu ni mis en DLT : la facture apparaît quand la base revient. Une base arrêtée lève une
  exception de connexion, pas une `DataIntegrityViolationException`, donc elle n'est jamais classée définitive.

Tests : `ConsultationTermineeKafkaTest` (message invalide, statut autre que `TERMINEE`, identifiant trop long,
doublon, champ inconnu) et `PanneBaseTest` (3 échecs de connexion simulés, puis facture créée, rien en DLT).
- Les deux topics sont déclarés au démarrage (beans `NewTopic`).

Vérifié avec ce compose : `docker compose stop facturation-db`, publier un événement, attendre, puis
`docker compose start facturation-db` : la facture apparaît, le DLT reste vide.

## Réglages

| Variable | Défaut | Rôle |
|---|---|---|
| `TARIF_CONSULTATION` | `60.000` | Tarif unique en dinars, figé dans la facture à sa création. Dans le projet complet, il est réglé dans `config-service` (`configurations/ms-facturation-service.yml`) ; la variable, si elle est définie, garde la priorité |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | `jdbc:postgresql://localhost:5432/facturation_db`, `facturation`, `facturation` | Base PostgreSQL |
| `KAFKA_BOOTSTRAP_SERVERS` | `localhost:9092` | Kafka |
| `JWT_SECRET` | clé de développement | Même clé que la passerelle et les services qui émettent les jetons |
| `EUREKA_URL` | `http://localhost:8761/eureka/` | Annuaire (`EUREKA_CLIENT_ENABLED=false` pour s'en passer) |
| `CONFIG_ENABLED`, `CONFIG_SERVER_URL` | `false`, `http://localhost:8888` | Configuration centralisée (optionnelle) |
