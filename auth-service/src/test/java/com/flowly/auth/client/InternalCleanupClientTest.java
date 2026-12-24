package com.flowly.auth.client;

import com.flowly.auth.config.DownstreamProperties;
import com.flowly.auth.config.KeycloakProperties;
import com.flowly.auth.exception.DownstreamServiceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@DisplayName("Тесты M2M клиента каскадной очистки данных (InternalCleanupClient)")
class InternalCleanupClientTest {

    private static final String KC_BASE = "http://keycloak:8080";
    private static final String CORE_BASE = "http://backend-java:8004";
    private static final String ANALYTICS_BASE = "http://analytics-service:8002";

    private MockRestServiceServer kcServer;
    private MockRestServiceServer coreServer;
    private MockRestServiceServer analyticsServer;
    private InternalCleanupClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder kcBuilder = RestClient.builder().baseUrl(KC_BASE);
        kcServer = MockRestServiceServer.bindTo(kcBuilder).build();

        RestClient.Builder coreBuilder = RestClient.builder().baseUrl(CORE_BASE);
        coreServer = MockRestServiceServer.bindTo(coreBuilder).build();

        RestClient.Builder analyticsBuilder = RestClient.builder().baseUrl(ANALYTICS_BASE);
        analyticsServer = MockRestServiceServer.bindTo(analyticsBuilder).build();

        KeycloakProperties kcProps = new KeycloakProperties(
                KC_BASE, "flowly", "flowly-auth-service", "secret",
                "flowly-auth-service", "analytics-internal-audience", true, false,
                Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        KeycloakServiceAccountTokenProvider tokenProvider =
                new KeycloakServiceAccountTokenProvider(kcBuilder.build(), kcProps);

        DownstreamProperties dsProps = new DownstreamProperties(
                CORE_BASE, ANALYTICS_BASE, true, Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        client = new InternalCleanupClient(
                coreBuilder.build(),
                analyticsBuilder.build(),
                tokenProvider,
                dsProps
        );
    }

    @Test
    @DisplayName("deleteCoreUserData отправляет M2M Bearer токен и повторяет запрос при 401")
    void deleteCoreUserData_retriesOn401() {
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"old-m2m\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"new-m2m\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-1"))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer old-m2m"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-1"))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-m2m"))
                .andRespond(withNoContent());

        client.deleteCoreUserData("kc-1");

        kcServer.verify();
        coreServer.verify();
    }

    @Test
    @DisplayName("deleteCoreUserData идемпотентен при 404 и выбрасывает 502 при 5xx")
    void deleteCoreUserData_handles404And5xx() {
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"m2m-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-absent"))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));
        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-broken"))
                .andRespond(withServerError());

        client.deleteCoreUserData("kc-absent");

        DownstreamServiceException ex = assertThrows(
                DownstreamServiceException.class,
                () -> client.deleteCoreUserData("kc-broken")
        );
        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatus());

        kcServer.verify();
        coreServer.verify();
    }

    @Test
    @DisplayName("evictAnalyticsUserCacheBestEffort не пробрасывает исключение при сбое analytics-service")
    void evictAnalyticsUserCacheBestEffort_swallowsDownstreamFailure() {
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"m2m-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        analyticsServer.expect(requestTo(ANALYTICS_BASE + "/internal/v1/analytics/cache/users/kc-1"))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer m2m-tok"))
                .andRespond(withServerError());

        client.evictAnalyticsUserCacheBestEffort("kc-1");

        kcServer.verify();
        analyticsServer.verify();
    }

    @Test
    @DisplayName("revokeCoreUserTokens отправляет POST с revokedBefore, повторяет при 401 и не падает при 5xx")
    void revokeCoreUserTokens_retriesOn401AndSwallows5xx() {
        Instant revokedBefore = Instant.parse("2026-12-23T19:10:00Z");

        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"old-m2m\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"new-m2m\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-1/revoke-tokens"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer old-m2m"))
                .andExpect(content().json("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-1/revoke-tokens"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-m2m"))
                .andExpect(content().json("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andRespond(withNoContent());
        coreServer.expect(requestTo(CORE_BASE + "/internal/v1/users/kc-2/revoke-tokens"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withServerError());

        client.revokeCoreUserTokens("kc-1", revokedBefore);
        client.revokeCoreUserTokens("kc-2", revokedBefore);

        kcServer.verify();
        coreServer.verify();
    }
}

