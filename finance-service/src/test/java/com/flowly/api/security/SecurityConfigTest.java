package com.flowly.api.security;

import com.flowly.api.config.openapi.paths.ApiPaths;
import com.flowly.api.controller.impl.InternalUserControllerImpl;
import com.flowly.api.handler.GlobalExceptionHandler;
import com.flowly.api.service.InternalUserService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.aop.AopAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        InternalUserControllerImpl.class,
        SecurityConfigTest.StubHealthController.class
})
@Import({
        AopAutoConfiguration.class,
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class,
        GlobalExceptionHandler.class,
        SecurityConfigTest.StubHealthController.class
})
@EnableConfigurationProperties(CorsProperties.class)
@DisplayName("Настройки безопасности и внутренних M2M эндпоинтов finance-service (SecurityConfig)")
class SecurityConfigTest {

    private static final UUID TARGET_UUID = UUID.fromString("550e8400-e29b-41d4-a716-446655440000");

    @Autowired
    MockMvc mockMvc;

    @MockBean
    JwtDecoder jwtDecoder;

    @MockBean
    InternalUserService internalUserService;

    @MockBean
    TokenRevocationService tokenRevocationService;

    @Test
    @DisplayName("GET /actuator/health доступен без токена (200)")
    void shouldAllowHealthWithoutToken() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("DELETE /internal/v1/users/{keycloakId} доступен только с ролью INTERNAL_SERVICE (204) и валидирует UUID (400)")
    void shouldAllowInternalServiceToDeleteUser() throws Exception {
        stubJwt("m2m-token", List.of("INTERNAL_SERVICE"));

        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer m2m-token"))
                .andExpect(status().isNoContent());

        verify(internalUserService).deleteUserByKeycloakId(TARGET_UUID);

        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/not-a-uuid")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer m2m-token"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("DELETE /internal/v1/users/{keycloakId} запрещён для USER и ADMIN (403)")
    void shouldDenyNonInternalRolesOnInternalDelete() throws Exception {
        stubJwt("user-token", List.of("USER"));
        stubJwt("admin-token", List.of("ADMIN"));

        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token"))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(403));

        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(internalUserService);
    }

    @Test
    @DisplayName("DELETE /internal/v1/users/{keycloakId} без токена возвращает 401")
    void shouldReturn401WithoutTokenOnInternalDelete() throws Exception {
        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    @DisplayName("POST /internal/v1/users/{keycloakId}/revoke-tokens доступен только для INTERNAL_SERVICE (204)")
    void shouldRestrictRevokeTokensToInternalService() throws Exception {
        stubJwt("m2m-token", List.of("INTERNAL_SERVICE"));
        stubJwt("user-token", List.of("USER"));
        stubJwt("admin-token", List.of("ADMIN"));

        mockMvc.perform(post(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID + "/revoke-tokens")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID + "/revoke-tokens")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID + "/revoke-tokens")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID + "/revoke-tokens")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer m2m-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"revokedBefore\":\"2026-12-23T19:10:00Z\"}"))
                .andExpect(status().isNoContent());

        verify(internalUserService).revokeUserTokens(
                TARGET_UUID,
                Instant.parse("2026-12-23T19:10:00Z")
        );
    }

    @Test
    @DisplayName("Пользовательские эндпоинты /api/v1/** доступны для USER/ADMIN (200) и запрещены для INTERNAL_SERVICE (403)")
    void shouldAllowOnlyUserOrAdminOnUserApiEndpoints() throws Exception {
        stubJwt("m2m-token", List.of("USER", "INTERNAL_SERVICE"));
        stubJwt("user-token", List.of("USER"));

        mockMvc.perform(get("/api/v1/stub-protected")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer m2m-token"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/stub-protected")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("JWT без sub возвращает 401")
    void shouldRejectJwtWithoutSubject() throws Exception {
        Jwt jwt = Jwt.withTokenValue("no-sub")
                .header("alg", "RS256")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", Map.of("roles", List.of("INTERNAL_SERVICE")))
                .build();
        when(jwtDecoder.decode("no-sub")).thenReturn(jwt);

        mockMvc.perform(delete(ApiPaths.INTERNAL_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer no-sub"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    @DisplayName("Неизвестный /internal/v1/** путь запрещён даже для INTERNAL_SERVICE (403)")
    void shouldDenyUnknownInternalEndpoint() throws Exception {
        stubJwt("m2m-token", List.of("INTERNAL_SERVICE"));

        mockMvc.perform(get(ApiPaths.INTERNAL_API_V1 + "/unknown")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer m2m-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Legacy /api/v1/auth/** больше не открыт публично в finance-service (401)")
    void shouldNotExposeLegacyAuthWhitelist() throws Exception {
        mockMvc.perform(get("/api/v1/auth/login"))
                .andExpect(status().isUnauthorized());
    }

    private void stubJwt(String tokenValue, List<String> roles) {
        Jwt jwt = Jwt.withTokenValue(tokenValue)
                .header("alg", "RS256")
                .subject("service-account-sub")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", Map.of("roles", roles))
                .build();
        when(jwtDecoder.decode(tokenValue)).thenReturn(jwt);
    }

    @RestController
    static class StubHealthController {
        @GetMapping("/actuator/health")
        String health() {
            return "UP";
        }

        @GetMapping("/api/v1/stub-protected")
        String protectedStub() {
            return "OK";
        }
    }
}
