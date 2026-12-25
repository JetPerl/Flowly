package com.flowly.auth.service;

import com.flowly.auth.audit.SecurityAuditLogger;
import com.flowly.auth.client.InternalCleanupClient;
import com.flowly.auth.client.KeycloakAuthClient;
import com.flowly.auth.client.KeycloakAuthClient.KeycloakTokenResponse;
import com.flowly.auth.exception.BusinessValidationException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.InvalidCredentialsException;
import com.flowly.auth.model.request.ChangePasswordRequest;
import com.flowly.auth.model.request.DeleteAccountRequest;
import com.flowly.auth.model.request.ForgotPasswordRequest;
import com.flowly.auth.model.request.LoginRequest;
import com.flowly.auth.model.request.LogoutRequest;
import com.flowly.auth.model.request.RefreshTokenRequest;
import com.flowly.auth.model.request.RegisterRequest;
import com.flowly.auth.model.response.AuthResponse;
import com.flowly.auth.service.impl.AuthServiceImpl;
import com.flowly.auth.service.impl.UserDeletionOrchestrator;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Модульные тесты сервиса аутентификации (AuthServiceImpl)")
class AuthServiceImplTest {

    @Mock
    private KeycloakAuthClient keycloakAuthClient;
    @Mock
    private JwtDecoder jwtDecoder;
    @Mock
    private UserDeletionOrchestrator userDeletionOrchestrator;
    @Mock
    private InternalCleanupClient internalCleanupClient;
    @Mock
    private SecurityAuditLogger auditLogger;

    private AuthServiceImpl authService;

    @BeforeEach
    void setUp() {
        authService = new AuthServiceImpl(
                keycloakAuthClient,
                jwtDecoder,
                userDeletionOrchestrator,
                internalCleanupClient,
                auditLogger
        );
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Регистрация нормализует email, создаёт пользователя в Keycloak и пишет аудит")
    void register_createsUserAndIssuesTokens() {
        when(keycloakAuthClient.createUser("user@flowly.dev", "Password123")).thenReturn("kc-uuid-1");
        when(keycloakAuthClient.passwordGrant("user@flowly.dev", "Password123"))
                .thenReturn(new KeycloakTokenResponse("acc-1", "ref-1", 900L));

        AuthResponse response = authService.register(new RegisterRequest("  User@Flowly.Dev ", "Password123"));

        assertEquals("acc-1", response.token());
        assertEquals("ref-1", response.refreshToken());
        assertEquals("Bearer", response.tokenType());
        assertEquals(900L, response.expiresIn());
        assertEquals("kc-uuid-1", response.keycloakId());
        assertEquals("user@flowly.dev", response.email());
        verify(auditLogger).registerSuccess("kc-uuid-1", "user@flowly.dev");
    }

    @Test
    @DisplayName("Регистрация откатывает созданного в Keycloak пользователя при ошибке выдачи токена")
    void register_rollsBackKeycloakUserWhenPasswordGrantFails() {
        when(keycloakAuthClient.createUser("user@flowly.dev", "Password123")).thenReturn("kc-uuid-2");
        when(keycloakAuthClient.passwordGrant("user@flowly.dev", "Password123"))
                .thenThrow(new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, "down"));

        assertThrows(
                DownstreamServiceException.class,
                () -> authService.register(new RegisterRequest("user@flowly.dev", "Password123"))
        );

        verify(keycloakAuthClient).deleteUserSafely("kc-uuid-2");
        verify(auditLogger).registerFailed("user@flowly.dev", "DownstreamServiceException");
    }

    @Test
    @DisplayName("Вход декодирует и валидирует выданный access-токен через JwtDecoder")
    void login_decodesClaimsViaJwtDecoder() {
        when(keycloakAuthClient.passwordGrant("user@flowly.dev", "Password123"))
                .thenReturn(new KeycloakTokenResponse("jwt-access", "jwt-refresh", 900L));
        when(jwtDecoder.decode("jwt-access")).thenReturn(buildJwt("kc-uuid-42", "user@flowly.dev"));

        AuthResponse response = authService.login(new LoginRequest("USER@FLOWLY.DEV", "Password123"));

        assertEquals("kc-uuid-42", response.keycloakId());
        assertEquals("user@flowly.dev", response.email());
        assertEquals("jwt-access", response.token());
        verify(auditLogger).loginSuccess("kc-uuid-42", "user@flowly.dev");
    }

    @Test
    @DisplayName("refreshToken сохраняет исходный refreshToken, если Keycloak не вернул новый")
    void refreshToken_fallsBackToOriginalRefreshToken() {
        when(keycloakAuthClient.refreshGrant("ref-old"))
                .thenReturn(new KeycloakTokenResponse("jwt-new", null, 900L));
        when(jwtDecoder.decode("jwt-new")).thenReturn(Jwt.withTokenValue("jwt-new")
                .header("alg", "RS256")
                .subject("kc-uuid-9")
                .claim("preferred_username", "u9@flowly.dev")
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(900))
                .build());

        AuthResponse response = authService.refreshToken(new RefreshTokenRequest("ref-old"));

        assertEquals("jwt-new", response.token());
        assertEquals("ref-old", response.refreshToken());
        assertEquals("kc-uuid-9", response.keycloakId());
        assertEquals("u9@flowly.dev", response.email());
    }

    @Test
    @DisplayName("refreshToken возвращает 502 при невалидной подписи токена от Keycloak")
    void refreshToken_throwsBadGatewayWhenDecodedJwtInvalid() {
        when(keycloakAuthClient.refreshGrant("ref-1"))
                .thenReturn(new KeycloakTokenResponse("corrupt-jwt", "ref-2", 900L));
        when(jwtDecoder.decode("corrupt-jwt")).thenThrow(new BadJwtException("bad signature"));

        DownstreamServiceException ex = assertThrows(
                DownstreamServiceException.class,
                () -> authService.refreshToken(new RefreshTokenRequest("ref-1"))
        );
        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatus());
    }

    @Test
    @DisplayName("logout и logoutAllSessions отзывают сессии и пишут аудит")
    void logoutAndLogoutAll_delegateToClient() {
        authenticate("kc-uuid-5", "u5@flowly.dev");

        authService.logout(new LogoutRequest("ref-token"));
        authService.logoutAllSessions();

        verify(keycloakAuthClient).logout("ref-token");
        verify(keycloakAuthClient).revokeAllSessions("kc-uuid-5");
        verify(internalCleanupClient).revokeCoreUserTokens(eq("kc-uuid-5"), any(Instant.class));
        verify(auditLogger).logoutSuccess();
        verify(auditLogger).logoutAllSuccess("kc-uuid-5");
    }

    @Test
    @DisplayName("changePassword проверяет текущий пароль, меняет пароль, отзывает сессии и выдаёт новые токены")
    void changePassword_succeedsAndRotatesSessions() {
        authenticate("kc-uuid-7", "user7@flowly.dev");
        when(keycloakAuthClient.passwordGrant("user7@flowly.dev", "OldPass123"))
                .thenReturn(new KeycloakTokenResponse("old-acc", "old-ref", 900L));
        Instant freshIssuedAt = Instant.parse("2026-12-23T19:15:00Z");
        when(keycloakAuthClient.passwordGrant("user7@flowly.dev", "NewPass456"))
                .thenReturn(new KeycloakTokenResponse("new-acc", "new-ref", 900L));
        when(jwtDecoder.decode("new-acc")).thenReturn(Jwt.withTokenValue("new-acc")
                .header("alg", "RS256")
                .subject("kc-uuid-7")
                .claim("email", "user7@flowly.dev")
                .issuedAt(freshIssuedAt)
                .expiresAt(freshIssuedAt.plusSeconds(900))
                .build());

        AuthResponse result = authService.changePassword(new ChangePasswordRequest("OldPass123", "NewPass456"));

        assertEquals("new-acc", result.token());
        assertEquals("new-ref", result.refreshToken());
        assertEquals("kc-uuid-7", result.keycloakId());

        InOrder order = inOrder(keycloakAuthClient, internalCleanupClient, auditLogger);
        order.verify(keycloakAuthClient).passwordGrant("user7@flowly.dev", "OldPass123");
        order.verify(keycloakAuthClient).logoutSafely("old-ref");
        order.verify(keycloakAuthClient).resetPassword("kc-uuid-7", "NewPass456");
        order.verify(keycloakAuthClient).revokeAllSessions("kc-uuid-7");
        order.verify(keycloakAuthClient).passwordGrant("user7@flowly.dev", "NewPass456");
        order.verify(internalCleanupClient).revokeCoreUserTokens("kc-uuid-7", freshIssuedAt);
        order.verify(auditLogger).passwordChanged("kc-uuid-7");
    }

    @Test
    @DisplayName("changePassword отклоняет совпадающий пароль (422) и неверный текущий пароль (401)")
    void changePassword_validatesSameAndWrongCurrentPassword() {
        authenticate("kc-uuid-7", "user7@flowly.dev");

        assertThrows(
                BusinessValidationException.class,
                () -> authService.changePassword(new ChangePasswordRequest("SamePass1", "SamePass1"))
        );

        when(keycloakAuthClient.passwordGrant("user7@flowly.dev", "WrongPass1"))
                .thenThrow(new InvalidCredentialsException("bad"));

        assertThrows(
                InvalidCredentialsException.class,
                () -> authService.changePassword(new ChangePasswordRequest("WrongPass1", "NewPass456"))
        );
        verifyNoInteractions(userDeletionOrchestrator);
    }

    @Test
    @DisplayName("deleteCurrentAccount проверяет пароль, закрывает временную сессию и делегирует удаление")
    void deleteCurrentAccount_verifiesPasswordAndDeletesAccount() {
        authenticate("kc-uuid-8", "user8@flowly.dev");
        when(keycloakAuthClient.passwordGrant("user8@flowly.dev", "MyPass123"))
                .thenReturn(new KeycloakTokenResponse("acc", "ref", 900L));

        authService.deleteCurrentAccount(new DeleteAccountRequest("MyPass123"));

        InOrder order = inOrder(keycloakAuthClient, userDeletionOrchestrator, auditLogger);
        order.verify(keycloakAuthClient).passwordGrant("user8@flowly.dev", "MyPass123");
        order.verify(keycloakAuthClient).logoutSafely("ref");
        order.verify(userDeletionOrchestrator).deleteUserAccount("kc-uuid-8");
        order.verify(auditLogger).selfAccountDeleted("kc-uuid-8");
    }

    @Test
    @DisplayName("deleteCurrentAccount запрещает самоудаление администратора (422)")
    void deleteCurrentAccount_rejectsAdminSelfDeletion() {
        SecurityContextHolder.getContext().setAuthentication(
                new JwtAuthenticationToken(
                        buildJwt("admin-uuid", "admin@flowly.dev"),
                        List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))
                )
        );

        assertThrows(
                BusinessValidationException.class,
                () -> authService.deleteCurrentAccount(new DeleteAccountRequest("AdminPass123"))
        );
        verifyNoInteractions(keycloakAuthClient, userDeletionOrchestrator);
    }

    @Test
    @DisplayName("deleteCurrentAccount не удаляет аккаунт при неверном пароле (401)")
    void deleteCurrentAccount_abortsOnWrongPassword() {
        authenticate("kc-uuid-8", "user8@flowly.dev");
        when(keycloakAuthClient.passwordGrant("user8@flowly.dev", "Wrong123"))
                .thenThrow(new InvalidCredentialsException("bad"));

        assertThrows(
                InvalidCredentialsException.class,
                () -> authService.deleteCurrentAccount(new DeleteAccountRequest("Wrong123"))
        );
        verifyNoInteractions(userDeletionOrchestrator);
    }

    @Test
    @DisplayName("requestPasswordReset нормализует email, отправляет письмо существующему пользователю и пишет аудит")
    void requestPasswordReset_sendsEmailWhenUserExists() {
        when(keycloakAuthClient.findUserIdByEmail("user@flowly.dev"))
                .thenReturn(Optional.of("kc-uuid-42"));

        authService.requestPasswordReset(new ForgotPasswordRequest("  User@Flowly.Dev "));

        verify(keycloakAuthClient).findUserIdByEmail("user@flowly.dev");
        verify(keycloakAuthClient).sendResetPasswordEmail("kc-uuid-42");
        verify(auditLogger).passwordResetRequested("user@flowly.dev");
    }

    @Test
    @DisplayName("requestPasswordReset не раскрывает отсутствие пользователя и не отправляет письмо")
    void requestPasswordReset_skipsEmailWhenUserMissing() {
        when(keycloakAuthClient.findUserIdByEmail("unknown@flowly.dev"))
                .thenReturn(Optional.empty());

        authService.requestPasswordReset(new ForgotPasswordRequest("unknown@flowly.dev"));

        verify(keycloakAuthClient).findUserIdByEmail("unknown@flowly.dev");
        org.mockito.Mockito.verify(keycloakAuthClient, org.mockito.Mockito.never())
                .sendResetPasswordEmail(any());
        verify(auditLogger).passwordResetRequested("unknown@flowly.dev");
    }

    private void authenticate(String subject, String email) {
        SecurityContextHolder.getContext().setAuthentication(
                new JwtAuthenticationToken(
                        buildJwt(subject, email),
                        List.of(new SimpleGrantedAuthority("ROLE_USER"))
                )
        );
    }

    private Jwt buildJwt(String subject, String email) {
        return Jwt.withTokenValue("jwt")
                .header("alg", "RS256")
                .subject(subject)
                .claim("email", email)
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(900))
                .build();
    }
}
