package com.flowly.analytics.security;

import com.flowly.analytics.controller.paths.ApiPaths;
import com.flowly.analytics.handler.GlobalExceptionHandler;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = SecurityConfigTest.StubAnalyticsController.class)
@Import({
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class,
        GlobalExceptionHandler.class,
        SecurityConfigTest.StubAnalyticsController.class
})
@EnableConfigurationProperties(CorsProperties.class)
@DisplayName("Настройки безопасности и ролевого доступа (SecurityConfig)")
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    @DisplayName("GET /actuator/health доступен без токена авторизации (200)")
    void shouldAllowHealthEndpointWithoutToken() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("POST /summary без токена возвращает 401 и HttpErrorResponse")
    void shouldReturn401WithErrorBodyWhenNoToken() throws Exception {
        mockMvc.perform(post(ApiPaths.SUMMARY))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.type").value("Unauthorized"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    @DisplayName("Невалидный или просроченный токен возвращает 401 и HttpErrorResponse")
    void shouldReturn401WhenTokenIsInvalid() throws Exception {
        when(jwtDecoder.decode("broken-token"))
                .thenThrow(new BadJwtException("Invalid JWT"));
        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer broken-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.type").value("Unauthorized"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    @DisplayName("POST /summary с ролью USER возвращает 403 и HttpErrorResponse")
    void shouldReturn403WhenUserCallsSummary() throws Exception {
        stubJwt("user-token", List.of("USER"));
        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer user-token"))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.type").value("Forbidden"))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    @DisplayName("DELETE /cache/users/{userId} с ролью ADMIN запрещён (403)")
    void shouldReturn403WhenAdminDeletesUserCache() throws Exception {
        stubJwt("admin-token", List.of("ADMIN"));
        mockMvc.perform(delete(ApiPaths.CACHE_USERS + "/user-1")
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    @DisplayName("GET /cache/stats доступен с ролью ADMIN (200)")
    void shouldAllowAdminToReadCacheStats() throws Exception {
        stubJwt("admin-token", List.of("ADMIN"));
        mockMvc.perform(get(ApiPaths.STATS)
                        .header("Authorization", "Bearer admin-token"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("POST /summary и DELETE /cache/users/{userId} доступны для INTERNAL_SERVICE с нормализацией роли")
    void shouldAllowInternalServiceWithNormalizedRole() throws Exception {
        stubJwt("service-token", List.of("  internal_service  "));
        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isOk());
        mockMvc.perform(delete(ApiPaths.CACHE_USERS + "/user-42")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Неизвестный эндпоинт запрещён даже для INTERNAL_SERVICE (403)")
    void shouldDenyUnknownEndpointEvenForInternalService() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(get(ApiPaths.API_V1 + "/unknown")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Swagger UI и OpenAPI закрыты при дефолтной конфигурации (403 даже с токеном)")
    void shouldDenySwaggerEndpointsByDefault() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(get("/swagger-ui/index.html")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/v3/api-docs")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GET /cache/stats доступен и для INTERNAL_SERVICE (200)")
    void shouldAllowInternalServiceToReadCacheStats() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(get(ApiPaths.STATS)
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Роль USER получает 403 на /cache/stats и DELETE /cache/users/{userId}")
    void shouldReturn403WhenUserCallsCacheEndpoints() throws Exception {
        stubJwt("user-token", List.of("USER"));
        mockMvc.perform(get(ApiPaths.STATS)
                        .header("Authorization", "Bearer user-token"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete(ApiPaths.CACHE_USERS + "/user-1")
                        .header("Authorization", "Bearer user-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST на неизвестный путь внутри /internal/v1/analytics запрещён (403)")
    void shouldDenyPostToUnknownEndpointEvenForInternalService() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(post(ApiPaths.API_V1 + "/unknown")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("JWT без realm_access не падает и возвращает 403")
    void shouldReturn403WhenRealmAccessIsMissing() throws Exception {
        Jwt jwt = Jwt.withTokenValue("no-roles-token")
                .header("alg", "RS256")
                .subject("test-subject")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
        when(jwtDecoder.decode("no-roles-token")).thenReturn(jwt);

        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer no-roles-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    @DisplayName("Роль с префиксом ROLE_ не дублируется (200)")
    void shouldNotDuplicateRolePrefix() throws Exception {
        stubJwt("prefixed-role-token", List.of("ROLE_INTERNAL_SERVICE"));

        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer prefixed-role-token"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("JWT без subject возвращает 401, а не 500")
    void shouldReturn401WhenSubjectIsMissing() throws Exception {
        Jwt jwt = Jwt.withTokenValue("no-sub-token")
                .header("alg", "RS256")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", Map.of("roles", List.of("INTERNAL_SERVICE")))
                .build();
        when(jwtDecoder.decode("no-sub-token")).thenReturn(jwt);

        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer no-sub-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    @DisplayName("DELETE /cache/users/{userId}/extra с лишним сегментом запрещён (403)")
    void shouldDenyDeleteCacheWithExtraPathSegment() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(delete(ApiPaths.CACHE_USERS + "/user-42/extra")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            ApiPaths.SUMMARY,
            ApiPaths.CATEGORIES,
            ApiPaths.CASHFLOW,
            ApiPaths.MERCHANTS,
            ApiPaths.TAGS,
            ApiPaths.ACCOUNTS,
            ApiPaths.INSIGHTS
    })
    @DisplayName("Все POST-эндпоинты аналитики доступны для INTERNAL_SERVICE (200)")
    void shouldAllowInternalServiceOnAllAnalyticsEndpoints(String path) throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(post(path)
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("@PreAuthorize AccessDeniedException пробрасывается в 403, а не съедается в 500")
    void shouldReturn403WhenMethodSecurityDeniesAccess() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(delete(ApiPaths.CACHE_USERS + "/forbidden-user")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.type").value("Forbidden"));
    }

    @Test
    @DisplayName("Неверный HTTP-метод на разрешённом пути режется Security (403)")
    void shouldDenyWrongHttpMethodOnAllowedPaths() throws Exception {
        stubJwt("service-token", List.of("INTERNAL_SERVICE"));
        mockMvc.perform(get(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/actuator/health")
                        .header("Authorization", "Bearer service-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Некорректный тип realm_access (не Map) не вызывает 500, а возвращает 403")
    void shouldReturn403WhenRealmAccessIsNotAMap() throws Exception {
        Jwt jwt = Jwt.withTokenValue("malformed-claim-token")
                .header("alg", "RS256")
                .subject("test-subject")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", "not-a-map")
                .build();
        when(jwtDecoder.decode("malformed-claim-token")).thenReturn(jwt);

        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer malformed-claim-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Пустая роль после префикса ROLE_ игнорируется (403)")
    void shouldIgnoreEmptyRoleAfterPrefix() throws Exception {
        stubJwt("empty-role-token", List.of("ROLE_", "role_   "));
        mockMvc.perform(post(ApiPaths.SUMMARY)
                        .header("Authorization", "Bearer empty-role-token"))
                .andExpect(status().isForbidden());
    }

    private void stubJwt(String tokenValue, List<String> roles) {
        Jwt jwt = Jwt.withTokenValue(tokenValue)
                .header("alg", "RS256")
                .subject("test-subject")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", Map.of("roles", roles))
                .build();
        when(jwtDecoder.decode(tokenValue)).thenReturn(jwt);
    }

    @RestController
    static class StubAnalyticsController {

        @GetMapping("/actuator/health")
        String health() {
            return "UP";
        }

        @GetMapping(ApiPaths.STATS)
        String stats() {
            return "ok";
        }

        @DeleteMapping(ApiPaths.CACHE_USERS + "/{userId}")
        @ResponseStatus(HttpStatus.NO_CONTENT)
        @PreAuthorize("#userId != 'forbidden-user'")
        void evictUserCache(@PathVariable String userId) {
        }

        @PostMapping({
                ApiPaths.SUMMARY,
                ApiPaths.CATEGORIES,
                ApiPaths.CASHFLOW,
                ApiPaths.MERCHANTS,
                ApiPaths.TAGS,
                ApiPaths.ACCOUNTS,
                ApiPaths.INSIGHTS
        })
        String analyticsEndpoint() {
            return "ok";
        }
    }
}
