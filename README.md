# ms-rendezvous-service

Planifie, reporte et annule les rendez-vous entre patients et médecins.
Spring Boot 3.5, OpenFeign, Resilience4j, PostgreSQL (`rendezvous_db`), port **8083**.

## Lancer

Ce service utilise les vrais services patient et médecin : il se lance avec tout le projet, depuis la racine.

```bash
docker compose up -d --build
```

Il est accessible par la passerelle, http://localhost:8080/rendezvous, avec un jeton (comptes et connexion :
README racine). Pages : « Rendez-vous » et « Mes rendez-vous » du portail, http://localhost:4200.

Lancer les tests (JDK 17+ et Maven) : `mvn test`. Ils n'ont besoin d'aucun autre service.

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

Depuis la racine du projet :

1. `docker compose stop ms-medecin-service`
2. Envoyer 5 fois le POST par la passerelle : réponse 503 avec un message clair.
3. Grafana (http://localhost:3000), panneau « Disjoncteurs » : `medecin` est ouvert, les appels suivants échouent sans attendre.
4. `docker compose start ms-medecin-service`, attendre qu'il soit `healthy` : les rendez-vous repassent.

Réglages : timeout de 2 s, 2 tentatives (jamais après un timeout), ouverture à 50 % d'échecs sur 5 appels minimum.

## Règles d'intégration

- **Jeton JWT** : vérifié par ce service (HS256, `JWT_SECRET`, même clé que la passerelle) ; jetons de
  rafraîchissement refusés ; santé, métriques et Swagger restent libres.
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
