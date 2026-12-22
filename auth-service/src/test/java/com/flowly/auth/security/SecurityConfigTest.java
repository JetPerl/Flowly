package com.flowly.auth.security;

import com.flowly.auth.controller.impl.AdminUserControllerImpl;
import com.flowly.auth.controller.impl.AuthControllerImpl;
import com.flowly.auth.controller.paths.ApiPaths;
import com.flowly.auth.handler.GlobalExceptionHandler;
import com.flowly.auth.model.response.AuthResponse;
import com.flowly.auth.service.AdminUserService;
import com.flowly.auth.service.AuthService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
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
        AuthControllerImpl.class,
        AdminUserControllerImpl.class,
        SecurityConfigTest.StubHealthController.class
})
@Import({
        SecurityConfig.class,
        CustomAuthenticationEntryPoint.class,
        CustomAccessDeniedHandler.class,
        GlobalExceptionHandler.class,
        SecurityConfigTest.StubHealthController.class
})
@EnableConfigurationProperties(CorsProperties.class)
@DisplayName("Настройки безопасности и ролевого доступа auth-service (SecurityConfig)")
class SecurityConfigTest {

    private static final UUID TARGET_UUID = UUID.fromString("550e8400-e29b-41d4-a716-446655440000");

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private AdminUserService adminUserService;

    @Test
    @DisplayName("GET /actuator/health доступен без токена (200)")
    void shouldAllowHealthWithoutToken() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("POST /api/v1/auth/login доступен публично даже при наличии просроченного Bearer-заголовка")
    void shouldAllowPublicAuthEndpointsEvenWithBrokenBearerHeader() throws Exception {
        when(jwtDecoder.decode("expired-token")).thenThrow(new BadJwtException("expired"));
        when(authService.login(any())).thenReturn(
                new AuthResponse("acc", "ref", 900L, TARGET_UUID.toString(), "user@flowly.dev")
        );

        mockMvc.perform(post(ApiPaths.AUTH_LOGIN)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer expired-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"user@flowly.dev\",\"password\":\"Secret123\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.keycloakId").value(TARGET_UUID.toString()))
                .andExpect(jsonPath("$.tokenType").value("Bearer"));
    }

    @Test
    @DisplayName("POST /api/v1/auth/register отклоняет слабый пароль с 400 Bad Request")
    void shouldValidatePasswordRulesOnRegister() throws Exception {
        mockMvc.perform(post(ApiPaths.AUTH_REGISTER)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"user@flowly.dev\",\"password\":\"weak\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(authService);
    }

    @Test
    @DisplayName("DELETE /api/v1/admin/users/{keycloakId} без токена возвращает 401")
    void shouldReturn401WhenAdminDeleteHasNoToken() throws Exception {
        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/" + TARGET_UUID))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    @DisplayName("DELETE /api/v1/admin/users/{keycloakId} запрещён для USER и INTERNAL_SERVICE (403)")
    void shouldDenyNonAdminRolesOnAdminDelete() throws Exception {
        stubJwt("user-token", List.of("USER"));
        stubJwt("svc-token", List.of("USER", "INTERNAL_SERVICE"));

        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));

        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer svc-token"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(adminUserService);
    }

    @Test
    @DisplayName("DELETE /api/v1/admin/users/{keycloakId} разрешён для ADMIN (204) и валидирует UUID (400)")
    void shouldAllowAdminDeleteAndValidateUuid() throws Exception {
        stubJwt("admin-token", List.of("ADMIN"));

        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
                .andExpect(status().isNoContent());

        verify(adminUserService).deleteUser(TARGET_UUID);

        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/not-a-uuid")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    @DisplayName("Swagger UI и неизвестные эндпоинты закрыты по умолчанию (403)")
    void shouldDenySwaggerAndUnknownEndpointsByDefault() throws Exception {
        stubJwt("admin-token", List.of("ADMIN"));

        mockMvc.perform(get("/v3/api-docs")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/unknown")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("JWT без subject возвращает 401")
    void shouldReturn401WhenSubjectMissing() throws Exception {
        Jwt jwt = Jwt.withTokenValue("no-sub")
                .header("alg", "RS256")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .claim("realm_access", Map.of("roles", List.of("ADMIN")))
                .build();
        when(jwtDecoder.decode("no-sub")).thenReturn(jwt);

        mockMvc.perform(delete(ApiPaths.ADMIN_USERS + "/" + TARGET_UUID)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer no-sub"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    @DisplayName("Защищённые пользовательские эндпоинты (/logout-all, /change-password, DELETE /me) требуют USER/ADMIN и отклоняют INTERNAL_SERVICE")
    void shouldProtectAuthenticatedUserAuthEndpoints() throws Exception {
        mockMvc.perform(post(ApiPaths.AUTH_LOGOUT_ALL)).andExpect(status().isUnauthorized());
        mockMvc.perform(post(ApiPaths.AUTH_CHANGE_PASSWORD)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"OldPass1\",\"newPassword\":\"NewPass2\"}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(delete(ApiPaths.AUTH_ME)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"OldPass1\"}"))
                .andExpect(status().isUnauthorized());

        stubJwt("svc-token", List.of("USER", "INTERNAL_SERVICE"));
        mockMvc.perform(post(ApiPaths.AUTH_LOGOUT_ALL)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer svc-token"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post(ApiPaths.AUTH_CHANGE_PASSWORD)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer svc-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"OldPass1\",\"newPassword\":\"NewPass2\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete(ApiPaths.AUTH_ME)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer svc-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"OldPass1\"}"))
                .andExpect(status().isForbidden());

        stubJwt("user-token", List.of("USER"));
        when(authService.changePassword(any())).thenReturn(
                new AuthResponse("acc2", "ref2", 900L, TARGET_UUID.toString(), "user@flowly.dev")
        );

        mockMvc.perform(post(ApiPaths.AUTH_LOGOUT_ALL)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token"))
                .andExpect(status().isNoContent());

        mockMvc.perform(post(ApiPaths.AUTH_CHANGE_PASSWORD)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"OldPass1\",\"newPassword\":\"NewPass2\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));

        mockMvc.perform(delete(ApiPaths.AUTH_ME)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer user-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"OldPass1\"}"))
                .andExpect(status().isNoContent());
    }

    private void stubJwt(String tokenValue, List<String> roles) {
        Jwt jwt = Jwt.withTokenValue(tokenValue)
                .header("alg", "RS256")
                .subject("11111111-1111-1111-1111-111111111111")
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
    }
}

