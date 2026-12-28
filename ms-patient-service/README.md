# ms-patient-service

Gestion administrative des patients : création, consultation, modification, suppression.
Django 6.1, Django REST Framework, PostgreSQL. Port 8000.

## Lancer

Avec tout le projet, depuis la racine : `docker compose up --build`.
Le service n'est pas publié sur l'hôte : on y accède par la passerelle, http://localhost:8080.

Au démarrage, le conteneur applique les migrations puis crée le compte de réception
(`DJANGO_SUPERUSER_USERNAME` / `DJANGO_SUPERUSER_PASSWORD`, valeurs de démo dans le `docker-compose.yml` racine).

## Authentification

Jeton JWT (djangorestframework-simplejwt), signé avec `SECRET_KEY`, la même clé que la passerelle.

```bash
curl -X POST http://localhost:8080/auth/token/ -H "Content-Type: application/json" \
  -d '{"username":"reception","password":"reception-demo-2026"}'
# -> {"refresh": "...", "access": "..."}  (access : 30 min, refresh : 1 jour)
```

La passerelle transmet `/auth/token/**` à `/api/auth/token/**` de ce service.

Le jeton d'accès contient le claim `role` (`PATIENT` ou `RECEPTIONNISTE`) et, pour un patient, `patientId`.
Un jeton obtenu par `/auth/token/refresh/` garde ces claims.

## Comptes patient

- Inscription publique : `POST /auth/register/patient` (passerelle) → `POST /api/auth/register/patient/`,
  avec `email`, `motDePasse`, `nom`, `prenom`, `date_naissance`, `telephone`, `assurance`.
  Le compte et la fiche sont créés dans une seule transaction ; le mot de passe passe les validateurs de Django
  (400 sinon). Réponse 201 `{"id": "<patientId>", "email": "..."}`.
- 409 si l'email existe déjà (majuscules ignorées).
- 409 « adressez-vous à la réception » si une fiche identique existe (nom, prénom, date de naissance) :
  elle n'est jamais rattachée automatiquement. La réception crée alors le compte :
  `POST /api/patients/{id}/compte/` avec `email` et `motDePasse` (409 si la fiche a déjà un compte).
- Connexion : `POST /auth/token/` avec `username` = l'email.
- Un patient ne voit que sa fiche (liste, `count`, recherche) ; la fiche d'un autre répond 404 ; aucune écriture (403).
- Les fiches existantes restent sans compte (champ en lecture `a_compte`).
- Supprimer une fiche (`DELETE /api/patients/{id}/`) désactive son compte, dans la même transaction : plus de
  connexion, le jeton `refresh` ne donne plus rien, et le jeton d'accès déjà émis est refusé ici (401).
  Ce jeton d'accès reste valable jusqu'à 30 min dans les autres services, limité aux données de ce patient.
- Rôle `RECEPTIONNISTE` seulement pour le personnel : compte `is_staff` ou groupe `Administrateurs` /
  `Receptionnistes`. Un compte ni patient ni personnel n'obtient aucun jeton (401) et, avec un jeton déjà émis,
  est refusé partout (403), même en lecture. La migration `0003` désactive les comptes de ce type déjà présents
  (fiches supprimées avant la correction) ; le personnel et le compte technique de rendez-vous ne changent pas.

## API

| Méthode | Chemin | Droits |
|---|---|---|
| GET | `/api/patients/` | patient (sa fiche seulement) ou personnel |
| GET | `/api/patients/{id}/` | patient (sa fiche seulement) ou personnel |
| GET | `/api/patients/count/` | patient (sa fiche seulement) ou personnel |
| POST | `/api/patients/` | administrateur (`is_staff`) ou groupe `Administrateurs` / `Receptionnistes` |
| PUT / PATCH | `/api/patients/{id}/` | idem |
| DELETE | `/api/patients/{id}/` | idem ; désactive aussi le compte de la fiche |
| POST | `/api/patients/{id}/compte/` | idem : crée le compte d'une fiche existante |
| POST | `/api/auth/register/patient/` | public |

- `id` est un UUID : c'est le `patientId` utilisé par rendez-vous, consultation et facturation.
- Champs : `nom`, `prenom`, `date_naissance` (pas dans le futur), `telephone`, `assurance` (facultatif).
- Liste paginée (10 par page, `?page_size=` jusqu'à 100), triée par nom puis prénom.
- Filtres : `?nom=` (contient), `?prenom=`, `?assurance=` ; recherche `?search=` sur nom, prénom, téléphone,
  assurance ; tri `?ordering=` sur `nom`, `prenom`, `date_naissance`, `created_at`.
- Documentation : `/api/docs/` (Swagger) et `/api/schema/`, sur le port 8000 du conteneur.

```bash
curl -X POST http://localhost:8080/api/patients/ -H "Authorization: Bearer <access>" \
  -H "Content-Type: application/json" \
  -d '{"nom":"Ben Salah","prenom":"Amine","date_naissance":"1990-04-12","telephone":"+21620111222","assurance":"CNAM"}'
```

## Eureka

Le service s'inscrit dans Eureka sous le nom `ms-patient-service` ; la passerelle l'appelle en `lb://ms-patient-service`.

- `gunicorn.conf.py` : au démarrage, le processus maître de gunicorn lance **une seule fois**
  `eureka_inscription.py`, avant de créer les 3 workers. Le service apparaît donc une seule fois dans Eureka.
- `eureka_inscription.py` (bibliothèque `py-eureka-client`) inscrit le **nom d'hôte** `ms-patient-service`, pas
  l'adresse IP : la passerelle appelle ce nom, et Django refuse (400) un hôte absent de `ALLOWED_HOSTS`.
  Battement toutes les 30 s ; à l'arrêt du conteneur, désinscription.
- Sans la variable `EUREKA_URL`, rien n'est inscrit (lancement local).

## Métriques

`GET /metrics` (django-prometheus), lu par Prometheus sur le port 8000, non routé par la passerelle.
Les 3 workers écrivent dans `PROMETHEUS_MULTIPROC_DIR`, et `/metrics` additionne leurs valeurs.
Pas de traces Zipkin pour ce service : voir `observabilite/README.md`.

## Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `SECRET_KEY` | Signature Django et JWT (même valeur que la passerelle) | clé de développement |
| `ALLOWED_HOSTS` | Noms d'hôte acceptés | `localhost,127.0.0.1` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL | `localhost`, `5432` |
| `EUREKA_URL` | Serveur Eureka, par exemple `http://discovery-service:8761/eureka/` | absent : pas d'inscription |
| `PROMETHEUS_MULTIPROC_DIR` | Dossier des métriques partagé par les workers | absent |
| `CORS_ALLOWED_ORIGINS` | Origines autorisées | `http://localhost:4200` |
| `PAGE_SIZE` | Taille de page | `10` |

## Tests

Ils ont besoin de PostgreSQL. Avec le compose racine démarré :

```bash
docker compose exec ms-patient-service python manage.py test
```

## Dépendances

`requirements.txt` est utilisé par le `Dockerfile`. `Pipfile` et `Pipfile.lock` contiennent les mêmes paquets,
pour `pipenv install`.
