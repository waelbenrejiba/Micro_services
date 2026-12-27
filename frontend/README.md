# frontend

Portail web du système de gestion hospitalière : Angular 19 (composants autonomes), servi par nginx sur le
port **4200**. Il ne parle qu'à la passerelle (`api-gateway`), jamais directement aux services.

## Lancer

Avec toute la pile, depuis la racine du projet :

```bash
docker compose up -d --build
# puis http://localhost:4200
```

En développement (pile Docker démarrée, passerelle sur le port 8080) :

```bash
npm ci
npx ng serve      # http://localhost:4200, appels d'API transmis par proxy.conf.json
npx ng build      # fichiers dans dist/browser
```

## Appels d'API

Le front appelle les chemins de la passerelle tels quels : `/auth`, `/medecins`, `/rendezvous`,
`/consultations`, `/factures` et `/api/patients`.

- en production, `nginx.conf` les transmet à `http://api-gateway:8080` ;
- avec `ng serve`, `proxy.conf.json` les transmet à `http://localhost:8080`.

Les pages de l'application ont des chemins différents (`/rendez-vous`, `/facturation`, `/equipe`...) :
un rechargement de page renvoie `index.html` et n'est jamais envoyé à la passerelle.

## Connexion et rôles

Un seul formulaire. Le front essaie `POST /auth/login` (ms-medecin-service : médecin, comptable,
administrateur), puis `POST /auth/token/` (ms-patient-service : patient, réception) si l'identifiant n'y est
pas reconnu. Un identifiant sans `@` va directement au second (les comptes du premier sont des e-mails).

Le rôle vient du claim `role` du jeton. Pages par rôle :

| Rôle | Pages |
|---|---|
| PATIENT | Mes rendez-vous (choisir un médecin et un créneau, reporter, annuler), Mes factures (lecture), Ma fiche (lecture) |
| RECEPTIONNISTE | Patients (fiches, création d'un compte pour une fiche existante), Rendez-vous |
| MEDECIN | Mon planning, Mes rendez-vous, Consultations (créer, modifier, terminer, historique d'un patient) |
| COMPTABLE | Factures (liste, filtre par statut, paiement avec mode) |
| ADMIN | Médecins (ajout, disponibilités), Factures |

Inscriptions publiques : compte patient (`/auth/register/patient`) et compte médecin
(`/auth/register/medecin`, avec le code d'inscription).

## Messages d'erreur

Le texte renvoyé par le serveur est affiché en clair. 401 : retour à la connexion (« Session expirée ») ;
403 : accès refusé ; 409 : par exemple « créneau déjà pris » ; 503 : service indisponible.
Chaque page affiche un état de chargement et un message quand la liste est vide.

## Limites connues

- ms-patient-service n'accepte que ses propres jetons. Le médecin, le comptable et l'administrateur ne voient
  donc pas les fiches : le patient est désigné par son identifiant (UUID).
- La réception choisit le patient d'un rendez-vous parmi les 100 premières fiches.
- Les jetons ne sont pas renouvelés : à leur expiration (30 min pour patient et réception, 1 h sinon),
  il faut se reconnecter.
- La connexion d'un patient laisse dans la console du navigateur une ligne « 401 » : c'est la réponse
  attendue de `/auth/login` avant l'essai sur `/auth/token/`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/main.ts` | Routes et droits par rôle |
| `src/app/api.ts` | Appels à la passerelle, jeton, messages d'erreur, calcul des créneaux |
| `src/app/connexion.ts` | Connexion et inscriptions |
| `src/app/pages.ts` | Pages de chaque rôle |
| `Dockerfile`, `nginx.conf` | Construction (Node 22) puis nginx ; healthcheck |
