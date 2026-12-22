package com.flowly.auth.client;

import com.flowly.auth.config.KeycloakProperties;
import com.flowly.auth.exception.AccountDisabledException;
import com.flowly.auth.exception.ConflictException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.InvalidCredentialsException;
import com.flowly.auth.exception.InvalidRequestException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.time.Duration;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withCreatedEntity;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@DisplayName("Тесты HTTP-клиента Keycloak (KeycloakAuthClient)")
class KeycloakAuthClientTest {

    private static final String BASE_URL = "http://keycloak:8080";

    private MockRestServiceServer server;
    private KeycloakAuthClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE_URL);
        server = MockRestServiceServer.bindTo(builder).build();
        RestClient restClient = builder.build();

        KeycloakProperties props = new KeycloakProperties(
                BASE_URL,
                "flowly",
                "flowly-auth-service",
                "test-secret",
                "flowly-auth-service",
                "analytics-internal-audience",
                true,
                false,
                Duration.ofSeconds(3),
                Duration.ofSeconds(5)
        );
        KeycloakServiceAccountTokenProvider tokenProvider =
                new KeycloakServiceAccountTokenProvider(restClient, props);

        client = new KeycloakAuthClient(restClient, tokenProvider, new ObjectMapper(), props);
    }

    @Test
    @DisplayName("createUser возвращает UUID из Location и кэширует сервисный токен")
    void createUser_returnsCreatedKeycloakId() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"access_token\":\"svc-tok-1\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer svc-tok-1"))
                .andRespond(withCreatedEntity(URI.create(BASE_URL + "/admin/realms/flowly/users/550e8400-e29b-41d4-a716-446655440000")));

        String keycloakId = client.createUser("user@flowly.dev", "Secret123");

        assertEquals("550e8400-e29b-41d4-a716-446655440000", keycloakId);
        server.verify();
    }

    @Test
    @DisplayName("createUser при 401 обновляет кэшированный сервисный токен и повторяет запрос")
    void createUser_retriesOnceOnExpiredAdminToken() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"stale-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users"))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer stale-tok"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"fresh-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users"))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer fresh-tok"))
                .andRespond(withCreatedEntity(URI.create(BASE_URL + "/admin/realms/flowly/users/uuid-retry-ok")));

        String id = client.createUser("retry@flowly.dev", "Secret123");

        assertEquals("uuid-retry-ok", id);
        server.verify();
    }

    @Test
    @DisplayName("createUser при 409 выбрасывает ConflictException")
    void createUser_throwsConflictOn409() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"svc-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users"))
                .andRespond(withStatus(HttpStatus.CONFLICT));

        assertThrows(ConflictException.class, () -> client.createUser("dup@flowly.dev", "Secret123"));
        server.verify();
    }

    @Test
    @DisplayName("passwordGrant различает invalid_grant (401), Account disabled (403) и invalid_client (503)")
    void passwordGrant_mapsKeycloakErrorsAccurately() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_grant\",\"error_description\":\"Invalid user credentials\"}"));
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_grant\",\"error_description\":\"Account disabled\"}"));
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_client\",\"error_description\":\"Invalid client secret\"}"));

        assertThrows(InvalidCredentialsException.class, () -> client.passwordGrant("a@b.com", "wrong"));
        assertThrows(AccountDisabledException.class, () -> client.passwordGrant("disabled@b.com", "Secret123"));

        DownstreamServiceException ex = assertThrows(
                DownstreamServiceException.class,
                () -> client.passwordGrant("a@b.com", "Secret123")
        );
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatus());
        server.verify();
    }

    @Test
    @DisplayName("logout идемпотентен при 400 invalid_grant")
    void logout_isIdempotentOnInvalidGrant() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/logout"))
                .andExpect(content().string(containsString("refresh_token=old-refresh")))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"error\":\"invalid_grant\",\"error_description\":\"Session not active\"}"));

        client.logout("old-refresh");
        server.verify();
    }

    @Test
    @DisplayName("disableUserAndRevokeSessions сохраняет существующие поля и выставляет enabled=false")
    void disableUserAndRevokeSessions_preservesExistingAttributes() {
        String uid = "550e8400-e29b-41d4-a716-446655440000";
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"svc-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users/" + uid))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$.firstName").value("Ivan"))
                .andExpect(jsonPath("$.attributes.locale[0]").value("ru"))
                .andRespond(withNoContent());
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users/" + uid + "/logout"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());

        client.disableUserAndRevokeSessions(uid, Map.of(
                "id", uid,
                "firstName", "Ivan",
                "enabled", true,
                "attributes", Map.of("locale", java.util.List.of("ru"))
        ));
        server.verify();
    }

    @Test
    @DisplayName("createUser и resetPassword маппят 400 Bad Request от Keycloak в InvalidRequestException")
    void createUserAndResetPassword_map400ToInvalidRequest() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"svc-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"errorMessage\":\"Password policy not met\"}"));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users/kc-1/reset-password"))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"errorMessage\":\"Invalid password\"}"));

        assertThrows(InvalidRequestException.class, () -> client.createUser("u@flowly.dev", "bad"));
        assertThrows(InvalidRequestException.class, () -> client.resetPassword("kc-1", "bad"));
        server.verify();
    }

    @Test
    @DisplayName("resetPassword и revokeAllSessions выполняют корректные вызовы Keycloak Admin API")
    void resetPasswordAndRevokeAllSessions_succeed() {
        server.expect(requestTo(BASE_URL + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"svc-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users/kc-9/reset-password"))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(jsonPath("$.type").value("password"))
                .andExpect(jsonPath("$.temporary").value(false))
                .andRespond(withNoContent());
        server.expect(requestTo(BASE_URL + "/admin/realms/flowly/users/kc-9/logout"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withNoContent());

        client.resetPassword("kc-9", "NewPass123");
        client.revokeAllSessions("kc-9");
        server.verify();
    }
}
