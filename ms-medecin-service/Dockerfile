FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
RUN mvn -q package -DskipTests
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/app.jar .
RUN groupadd -r app && useradd -r -g app app && mkdir -p data && chown -R app:app data
USER app
ENTRYPOINT ["java","-jar","app.jar"]
