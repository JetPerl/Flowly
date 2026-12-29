# syntax=docker/dockerfile:1.7
FROM maven:3.9.9-eclipse-temurin-21-alpine AS build
WORKDIR /workspace
COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S flowly && adduser -S flowly -G flowly
USER flowly
COPY --from=build /workspace/target/*.jar app.jar
EXPOSE 8004
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:${SERVER_PORT:-8004}/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
