# Conformité aux exigences

État au 28/12/2026. **Fait** : en place et vérifié en l'exécutant. **Partiel** : en place avec un écart, décrit.
**Non fait** : absent.

Le cahier des charges est `docs/cahier-des-charges.docx` (Phase 1 : cahier des charges et architecture). Il est
comparé point par point au projet dans les sections « Cahier des charges » plus bas.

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
| CI | Fait | `.github/workflows/ci.yml` : tests des services Java, Node et Django, construction du frontend, puis des images. Sur GitHub, branche `integration`, commit `4b3b986` (28/12/2026) : 10 jobs sur 10 réussis (https://github.com/waelbenrejiba/Micro_services/actions/runs/52288428975) | Les commits suivants (pas encore poussés) ont tourné en local seulement ; GitHub les testera au prochain push |

## Cahier des charges : API de chaque service (partie B)

| Service | API demandée | État | Écart |
|---|---|---|---|
| ms-patient-service | `POST /patients` ; `GET /patients/{id}` ; `GET /patients?nom=` ; `PUT /patients/{id}` ; `DELETE /patients/{id}` | Fait, avec écart | Les chemins sont `/api/patients/` avec un `/` final (préfixe et convention de Django), par la passerelle aussi. Non changé : le front-end, rendez-vous (OpenFeign) et la collection Postman utilisent ces chemins. `?nom=` cherche « contient », sans tenir compte des majuscules |
| ms-patient-service, données | Patient (id, nom, prénom, date de naissance, téléphone, assurance) ; base `patient_db` | Fait | `id` est un UUID ; en plus, un lien optionnel vers un compte (lot 6). PostgreSQL `patient_db` |
| ms-medecin-service | `POST /medecins` ; `GET /medecins/{id}` ; `GET /medecins?specialite=` ; `GET /medecins/{id}/disponibilites` ; `PUT /medecins/{id}/disponibilites` | Fait | — |
| ms-medecin-service, données | Médecin (id, nom, spécialité), Disponibilité (médecin, jour, créneau) ; base `medecin_db` | Fait, avec écart | Base H2 en fichier dans le conteneur du service, pas un serveur de base à part |
| ms-rendezvous-service | `POST /rendezvous` ; `GET /rendezvous/{id}` ; `GET /rendezvous?patientId=` ; `PUT /rendezvous/{id}` ; `DELETE /rendezvous/{id}` | Fait | `DELETE` annule (statut `ANNULE`, créneau libéré) au lieu d'effacer la ligne : l'historique reste. En plus : `?medecinId=` |
| ms-rendezvous-service, appels | Patient et médecin par OpenFeign ; disjoncteur sur l'appel vers médecin | Fait | Disjoncteur aussi sur l'appel vers patient |
| ms-consultation-service | `POST /consultations` ; `GET /consultations/{id}` ; `GET /consultations/patient/{patientId}` ; `PUT /consultations/{id}` | Fait | En plus : `PUT /consultations/{id}/terminer`, qui publie l'événement « consultation terminée » |
| ms-consultation-service, données et appels | Consultation (id, rendezVousId, patientId, diagnostic, ordonnance, date) ; appel de rendez-vous par OpenFeign ; événement Kafka | Fait, avec écart | Service en Node.js (technologie au choix du responsable) : OpenFeign n'existe pas en Node, l'appel vers rendez-vous est un `fetch` HTTP avec timeout de 2 s et disjoncteur `opossum`. Base MongoDB |
| ms-facturation-service | `GET /factures/{id}` ; `GET /factures?statut=` ; `GET /factures/patient/{patientId}` ; `PUT /factures/{id}/paiement` | Fait | `GET /factures` sans filtre renvoie toutes les factures |
| ms-facturation-service, données et appels | Facture (id, consultationId, patientId, montant, statut de paiement) ; aucun OpenFeign ; consomme « consultation terminée » | Fait | En plus : `rendezVousId`, `medecinId`, dates d'émission et de paiement, mode de paiement |

## Cahier des charges : les 8 fonctionnalités

| Fonctionnalité | État | Où le voir | Écart |
|---|---|---|---|
| 1. Réceptionniste : enregistrer un patient et consulter sa fiche, sans doublon | Fait | `POST /api/patients/`, `GET /api/patients/{id}/`, recherche `?nom=` ; pages « Patients » et fiche | Corrigé le 28/12/2026 : la réception pouvait créer deux fiches identiques. Maintenant 409 si une fiche a déjà le même nom, prénom (majuscules ignorées) et date de naissance ; 2 tests ajoutés |
| 2. Administrateur : gérer les médecins, leurs spécialités et leurs disponibilités | Partiel | `POST /medecins` (ADMIN), `PUT /medecins/{id}/disponibilites` (ADMIN ou le médecin lui-même) ; page « Équipe » | Pas de modification ni de suppression d'un médecin (et donc de sa spécialité) : l'API du cahier des charges n'en prévoit pas. Non ajouté |
| 3. Patient : prendre un rendez-vous avec un médecin disponible | Fait | Page « Mes rendez-vous » ; rendez-vous vérifie les disponibilités auprès de médecin ; créneau déjà pris : 409 | — |
| 4. Réceptionniste : annuler ou reporter un rendez-vous, le créneau est libéré | Fait | `DELETE` et `PUT /rendezvous/{id}` ; tests `annulerLibereLeCreneau` et `reporter` | — |
| 5. Médecin : enregistrer une consultation (diagnostic, ordonnance) | Fait | `POST` et `PUT /consultations` ; page « Consultations » | — |
| 6. Médecin : consulter l'historique médical d'un patient | Fait | `GET /consultations/patient/{patientId}` | — |
| 7. Comptable : facture générée automatiquement à la fin d'une consultation | Fait | Événement Kafka `consultation-terminee` ; `scripts/demo-e2e.sh`, étapes 4 à 6 | — |
| 8. Comptable : enregistrer le paiement d'une facture | Fait | `PUT /factures/{id}/paiement` : 200, puis 409 au second paiement ; page « Factures » | — |

## Cahier des charges : exigences non fonctionnelles

| Exigence | État | Preuve (exécutée le 28/12/2026) | Écart |
|---|---|---|---|
| Médecin ou patient indisponible : la prise de rendez-vous répond vite par un 503 avec un message clair (disjoncteur et repli), sans bloquer les autres services | Fait, avec écart | Médecin arrêté, `POST /rendezvous` : 503 « Le service médecin est momentanément indisponible, réessayez dans quelques instants » ; patient arrêté : 503, même message pour le service patient. Les autres routes répondent 200 pendant la panne | Le premier appel après la panne prend jusqu'à 6,2 s (2 essais, nom d'hôte du conteneur arrêté introuvable) ; ensuite le disjoncteur s'ouvre et la réponse prend 0,07 à 0,6 s |
| Passerelle : un service injoignable donne un 503 clair | Fait | Corrigé le 28/12/2026 (avant : 500 pendant environ 1 minute). Mesure dans `CHANGEMENTS.md`, section « Passerelle » | — |
| Performance : 95 % des requêtes en moins de 500 ms | Fait | Panneau Grafana « Latence p95 » ; trafic normal pendant 2 minutes (lectures sur médecins, rendez-vous, patients, factures) : p95 entre 23 et 58 ms selon le service | Mesuré sur une machine de développement, sans test de charge. Consultation non sollicitée par ce trafic |
| Timeout de 2 s sur les appels entre services | Fait, avec écart | Rendez-vous → patient et médecin : 2 s (connexion et lecture) ; consultation → rendez-vous : 2 s ; passerelle → services : connexion 2 s | La passerelle attend la réponse 10 s : la clôture d'une consultation enchaîne plusieurs appels (jusqu'à 3 essais de 2 s), un délai de 2 s couperait des requêtes qui réussissent |
| Données médicales accessibles seulement au rôle autorisé | Fait | Consultations (diagnostic, ordonnance) : rôle `MEDECIN` seulement ; les deux routes de facturation de consultation renvoient un résumé sans données médicales, jamais au patient (403) ; factures : comptable, administrateur, et le patient pour les siennes ; rendez-vous : patient, médecin, réception et administrateur seulement (comptable : 403) ; fiches : le patient (la sienne) et le personnel ; le compte d'une fiche supprimée est désactivé (corrigé le 28/12/2026) | Après la suppression d'une fiche, le jeton d'accès déjà émis reste valable jusqu'à 30 min dans les autres services, limité aux données de ce patient |
| Seule la passerelle est exposée aux clients | Fait, avec écart | Aucun service métier ni aucune base n'est publié sur l'hôte : seulement la passerelle (8080) et le front-end (4200), qui passe par elle | Les outils de démonstration sont aussi publiés : Eureka 8761, configuration 8888, Prometheus 9090, Grafana 3000, Zipkin 9411 |
| Une base par service ; facturation par événement, cohérente même si la facturation est arrêtée | Fait | Test de panne de `demo-e2e.sh` (étape 8) : consultation terminée pendant l'arrêt, facture créée au redémarrage | Médecin : H2 (voir plus haut) |
| Métriques et traces consultables | Partiel | Prometheus (8 cibles UP), Grafana, Zipkin | Pas de traces pour Node (consultation) ni Django (patient) |
| Tout démarre avec une seule commande de déploiement par conteneurs | Fait | `docker compose up -d --build` | — |

## Autres points du cahier des charges

| Point | État | Où le voir | Écart |
|---|---|---|---|
| Les 5 acteurs (réceptionniste, médecin, patient, comptable, administrateur) | Fait | Un compte par rôle, `docs/captures/` (14 pages) | Médecin, comptable et administrateur voient l'identifiant du patient, pas son nom |
| Le patient prend et suit lui-même ses rendez-vous ; il ne voit que ses données | Fait | Inscription `POST /auth/register/patient`, page « Mes rendez-vous » ; tests « patient A / patient B » dans patient, rendez-vous, consultation et facturation | — |
| Architecture (schéma de la partie B) : passerelle, annuaire, configuration, Kafka, observabilité | Fait | `README.md`, schéma Mermaid | `config-service` n'est pas inscrit dans Eureka (adresse fixe, démarré avant les autres) |
| Organisation de l'équipe | Fait, avec écart | Tableau des services du `README.md` | L'intégration finale (compose racine, branche `integration`) a été faite par Dhia Kort, alors que le cahier la donne à Salima ; détail dans `CHANGEMENTS.md` |
| Démarrage complet sans Internet, hors téléchargement des images et dépendances (consignes) | Partiel | `docker compose up -d --build` | Le front-end charge sa police depuis Google Fonts (police par défaut sans Internet) |
| Aucun secret réel dans les fichiers versionnés (consignes) | Fait | `.env` jamais versionné, `.env.example` sans secret ; contrôles des scripts `integration-*.ps1` | — |

## Preuves

| Vérification | Résultat |
|---|---|
| Tests des services | config 2, médecin 7, rendez-vous 33, facturation 25, consultation 9, patient 23 : 99 tests, tous passent |
| `scripts/demo-e2e.sh` | Réussi deux fois de suite (36 contrôles, test de panne compris) |
| Newman (collection Postman) | 26 requêtes, 32 assertions, 0 échec, lancé juste après le test de panne |
| Parcours navigateur (Playwright) | 5 rôles, 14 captures, aucune erreur JavaScript |
| Migration du compte patient | 17 fiches avant et après, données identiques (empreinte md5), aucune perte |

Résultats de la vérification finale depuis zéro (volumes supprimés, images reconstruites) : voir la fin de
`CHANGEMENTS.md`, section « Vérification finale ».
