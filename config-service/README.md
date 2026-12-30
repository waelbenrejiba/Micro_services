# config-service

Configuration centralisée des services Java : Spring Cloud Config Server, port **8888**, profil `native`
(les fichiers sont dans le projet, pas dans un dépôt Git).

## Fichiers servis

Dans `src/main/resources/configurations/` :

| Fichier | Lu par | Contenu |
|---|---|---|
| `application.yml` | tous les services branchés | niveau de log par défaut |
| `api-gateway.yml` | passerelle | timeouts vers les services (connexion 2 s, réponse 8 s), logs |
| `ms-medecin-service.yml` | médecin | logs |
| `ms-rendezvous-service.yml` | rendez-vous | timeouts OpenFeign (2 s), logs |
| `ms-facturation-service.yml` | facturation | **tarif de la consultation** (60.000 DT), logs |

**Jamais de secret ici** : mots de passe, clé JWT et code d'inscription médecin restent dans les variables
d'environnement (`docker-compose.yml`, `.env`). Un test vérifie qu'aucun fichier servi ne contient `password`,
`secret` ou `mot-de-passe`.

**Pas de traçage** : ce projet n'a pas de serveur Zipkin. Les fichiers servis n'activent donc ni `tracing`,
ni `zipkin`, ni `observation-enabled` (un test le vérifie) ; sinon les services enverraient leurs traces
vers un serveur absent.

Un `${VARIABLE:défaut}` est transmis tel quel et résolu par le service qui le reçoit : pour le tarif,
la variable `TARIF_CONSULTATION`, si elle est définie sur ms-facturation-service, garde donc la priorité.

Voir ce que reçoit un service : http://localhost:8888/ms-facturation-service/default (port ouvert seulement sur ce PC).

Changer un réglage : modifier le fichier, puis reconstruire seulement ce service et redémarrer le service concerné.
Il n'y a pas de rechargement à chaud.

```powershell
docker compose -p hopital-main up -d --build config-service
docker compose -p hopital-main restart ms-facturation-service
```

## Services branchés

| Service | Comment |
|---|---|
| api-gateway, ms-medecin-service, ms-rendezvous-service, ms-facturation-service | `spring.config.import: optional:configserver:...`, activé par `CONFIG_ENABLED=true` et `CONFIG_SERVER_URL` (dans le compose) |
| ms-patient-service (Django), ms-consultation-service (Node), discovery-service (Eureka) | **non branchés** : ils restent configurés par leurs variables d'environnement |

Grâce à `optional:`, un service démarre même si le serveur de configuration est arrêté : il garde alors les
valeurs de son propre `application.yml`. Hors Docker, `CONFIG_ENABLED` vaut `false` par défaut : rien ne change.

## Lancer

Avec tout le projet : `docker compose -p hopital-main up -d --build` à la racine. Seul :

```powershell
mvn spring-boot:run          # ou : docker build -t config-service . ; docker run -p 8888:8888 config-service
mvn test                     # JDK 17 ou plus
# sans JDK local : Maven dans un conteneur Java 17, cache dans un volume
docker run --rm -v "${PWD}:/app" -v hopital-maven-cache:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B test
```
