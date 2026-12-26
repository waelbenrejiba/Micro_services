# projet-ms — Spring Boot microservices (ms-candidats + ms-reservation)

Java 17+ / Spring Boot 3.3.5 / Spring Cloud 2023.0.3. Bases H2 en mémoire : aucune installation requise.

## Ouvrir dans IntelliJ
1. File > Open > sélectionner le dossier `projet-ms` (le `pom.xml` parent).
2. Attendre l'import Maven. Vérifier le JDK 17+ (File > Project Structure > Project SDK).

## Ordre de lancement (Run de chaque classe *Application)
1. eureka-server        -> http://localhost:8761
2. ms-candidats         -> :8081
3. ms-reservation       -> :8082
4. api-gateway          -> :8080

Attendre ~30 s que les services apparaissent dans Eureka.

## Tester
Ouvrir `requests.http` dans IntelliJ et cliquer sur le bouton Run de chaque requête.

Direct : http://localhost:8081/api/candidats | http://localhost:8082/api/reservations
Via gateway : http://localhost:8080/api/candidats | http://localhost:8080/api/reservations
Console H2 : http://localhost:8081/h2-console (JDBC URL: jdbc:h2:mem:candidats_db)
