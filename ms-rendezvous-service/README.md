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
- **401** : jeton absent, invalide, expiré ou de rafraîchissement
- **403** : patient qui agit pour un autre patient ; rôle non autorisé (`COMPTABLE`, jeton sans rôle)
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

Le `docker-compose.yml` du service médecin (Eureka, passerelle, médecin) est inclus tel quel. Placer les dossiers côte à côte :

```
Ms-Medecin-main/              branche medecin
Micro_services-Ms-Patient/    branche Ms-Patient
ms-rendezvous-service/        branche Ms-rendez_vous
```

Puis, dans `ms-rendezvous-service` :

```bash
docker compose -f docker-compose.integration.yml up --build
```

Si les dossiers ont un autre nom, l'indiquer dans les variables `MEDECIN_DIR` et `PATIENT_DIR`.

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

Le code des services médecin et patient n'est pas modifié. `docker-compose.integration.yml` ajoute seulement :

- ce service et sa base ;
- ms-patient-service, qui n'est pas dans le compose du service médecin, avec sa base et un compte de démonstration ;
- les routes `/rendezvous/**`, `/api/patients/**` et `/auth/token/**` de la passerelle, par variable d'environnement
  (`integration/passerelle.yml`).

## Règles d'intégration

- **Jeton JWT** : vérifié par ce service (HS256, `JWT_SECRET`, même clé que la passerelle) ; jetons de
  rafraîchissement refusés ; santé, métriques et Swagger restent libres ; le profil `demo` n'exige aucun jeton.
  L'en-tête `Authorization` reçu est aussi transmis au service médecin. Sans jeton valide : 401.
- **Rôle PATIENT** (claim `role`, avec `patientId`) : il crée, voit, reporte et annule seulement ses rendez-vous.
  `patientId` du corps ou du filtre différent du sien : 403 ; sans filtre, la liste ne contient que les siens ;
  rendez-vous d'un autre : 404 ; jeton patient sans `patientId` valide : 403. Les autres rôles ne changent pas.
- **Rôles autorisés sur `/rendezvous`** : `PATIENT`, `MEDECIN`, `RECEPTIONNISTE`, `ADMIN`. `COMPTABLE`, un rôle
  inconnu ou un jeton sans claim `role` : 403.
- **Compte patient** : ms-patient-service n'accepte que ses propres jetons. Ce service s'y connecte donc avec son compte
  (`PATIENT_USER`, `PATIENT_PASSWORD`) et renouvelle son jeton quand il expire.
- **Disponibilités** : `jour` accepte `Lundi` (chaque semaine), `2027-01-11` ou `11/01/2027` ;
  `creneau` accepte `09:00-12:00`, `9h-12h30` ou `09:00`. Une valeur illisible est ignorée et signalée dans les logs.
- **Rendez-vous** : 30 minutes, à l'heure pile ou à la demie, entièrement dans un créneau.
- **Service patient** : `GET /api/patients/{id}/`, `id` de type UUID, 404 si le patient est inconnu. Il n'est pas inscrit dans Eureka,
  son adresse est donc donnée par `PATIENT_URL` (laisser vide quand il le sera).
- **Consultation** : `GET /rendezvous/{id}` renvoie `id`, `patientId` (UUID), `medecinId`, `dateHeure`, `statut` (`CONFIRME` ou `ANNULE`).
- **Configuration centralisée** : `CONFIG_ENABLED=true` et `CONFIG_SERVER_URL`.
- **Observabilité** : métriques sur `/actuator/prometheus` ; les traces ne sont pas configurées.
