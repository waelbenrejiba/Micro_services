# ms-rendezvous-service

Planifie, reporte et annule les rendez-vous entre patients et médecins.
Spring Boot 3.5, OpenFeign, Resilience4j, PostgreSQL (`rendezvous_db`), port **8083**.

## Lancer seul (démo)

Seul Docker est nécessaire. Les services patient et médecin sont remplacés par de faux services.

```bash
docker compose up --build
```

- Swagger : http://localhost:8083/swagger-ui.html
- Santé : http://localhost:8083/actuator/health
- État des disjoncteurs : http://localhost:8083/actuator/circuitbreakers

Données de démo : patients `11111111-1111-1111-1111-111111111111` et `22222222-2222-2222-2222-222222222222`, médecins 1 et 2, libres les 7 prochains jours à 09:00, 09:30, 10:00 et 14:00.

Lancer les tests (JDK 17+ et Maven) : `mvn test`

## API

| Méthode | URL | Rôle | Réponses |
|---|---|---|---|
| POST | `/rendezvous` | Prendre un rendez-vous | 201, 400, 401, 404, 409, 503 |
| GET | `/rendezvous/{id}` | Consulter | 200, 404 |
| GET | `/rendezvous?patientId=&medecinId=` | Lister (filtres optionnels) | 200 |
| PUT | `/rendezvous/{id}` | Reporter ou modifier | 200, 400, 401, 404, 409, 503 |
| DELETE | `/rendezvous/{id}` | Annuler | 204, 404 |

Corps de POST et PUT (mettre une date future) :

```json
{ "patientId": "11111111-1111-1111-1111-111111111111", "medecinId": 1, "dateHeure": "2027-01-11T09:00:00" }
```

- **400** : champ manquant ou date passée
- **401** : jeton absent ou expiré (avec le vrai service médecin)
- **404** : patient, médecin ou rendez-vous inconnu
- **409** : médecin non disponible, créneau déjà pris, patient déjà occupé, rendez-vous annulé
- **503** : service patient ou médecin en panne

DELETE ne supprime pas la ligne : le statut passe à `ANNULE`, le créneau redevient libre et l'historique est conservé.

## Démontrer le disjoncteur

1. `docker compose stop faux-medecin`
2. Envoyer 5 fois le POST : réponse 503 avec un message clair.
3. `/actuator/circuitbreakers` : `medecin` est `OPEN`, les appels suivants échouent sans attendre.
4. `docker compose start faux-medecin`, attendre 10 s : les rendez-vous repassent.

Réglages : timeout de 2 s, 2 tentatives (jamais après un timeout), ouverture à 50 % d'échecs sur 5 appels minimum.

## Tester avec les vrais services patient et médecin

Placer `Ms-Medecin-main` et `Micro_services-Ms-Patient` à côté de `ms-rendezvous-service`, puis :

```bash
docker compose -f docker-compose.integration.yml up --build
```

Tout passe par la passerelle, http://localhost:8080 (Eureka : http://localhost:8761).

1. Médecin : `POST /auth/register/medecin` (`nom`, `specialite`, `email`, `motDePasse`, `code` = `MED-2026`),
   puis `POST /auth/login` qui renvoie `token` et `medecinId`
2. Médecin : `PUT /medecins/{medecinId}/disponibilites` avec `[{"jour": "Lundi", "creneau": "09:00-12:00"}]`
3. Réceptionniste : `POST /auth/token/` avec `username` = `reception` et `password` = `reception-demo-2026`,
   qui renvoie `access`
4. Réceptionniste : `POST /api/patients/` (`nom`, `prenom`, `date_naissance`, `telephone`, `assurance`), qui renvoie l'`id`
5. Réceptionniste ou médecin : `POST /rendezvous` avec cet `id`, pour un lundi à venir

Sauf pour les connexions, ajouter l'en-tête `Authorization: Bearer <jeton>`.
Garder le `/` final des adresses `/auth/token/` et `/api/patients/`, Django l'exige.

Ce que `docker-compose.integration.yml` ajoute sans modifier le code des autres, à reprendre dans leurs projets :

- **Passerelle** : les routes `/rendezvous/**`, `/api/patients/**` et `/auth/token/**`
- **Service patient** : la création des tables au démarrage (`migrate`) et `integration/auth.py`,
  qui lui fait accepter les jetons de ms-medecin-service

## Règles d'intégration

- **Jeton JWT** : l'en-tête `Authorization` reçu est transmis aux services patient et médecin. Sans jeton valide : 401.
- **Disponibilités** : `jour` accepte `Lundi` (chaque semaine), `2027-01-11` ou `11/01/2027` ;
  `creneau` accepte `09:00-12:00`, `9h-12h30` ou `09:00`. Une valeur illisible est ignorée et signalée dans les logs.
- **Rendez-vous** : 30 minutes, à l'heure pile ou à la demie, entièrement dans un créneau.
- **Service patient** : `GET /api/patients/{id}/`, `id` de type UUID, 404 si le patient est inconnu. Il n'est pas inscrit dans Eureka,
  son adresse est donc donnée par `PATIENT_URL` (laisser vide quand il le sera).
- **Consultation** : `GET /rendezvous/{id}` renvoie `id`, `patientId` (UUID), `medecinId`, `dateHeure`, `statut` (`CONFIRME` ou `ANNULE`).
- **Configuration centralisée** : `CONFIG_ENABLED=true` et `CONFIG_SERVER_URL`.
- **Observabilité** : métriques sur `/actuator/prometheus` ; les traces ne sont pas configurées.
