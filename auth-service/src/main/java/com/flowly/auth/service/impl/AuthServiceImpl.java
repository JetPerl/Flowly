package com.flowly.auth.service.impl;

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
import com.flowly.auth.service.AuthService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;

/**
 * Stateless сервис регистрации, входа, смены пароля, управления сессиями и удаления аккаунта через Keycloak.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class AuthServiceImpl implements AuthService {

    private final KeycloakAuthClient keycloakAuthClient;
    private final JwtDecoder jwtDecoder;
    private final UserDeletionOrchestrator userDeletionOrchestrator;
    private final InternalCleanupClient internalCleanupClient;
    private final SecurityAuditLogger auditLogger;

    @Override
    public AuthResponse register(RegisterRequest request) {
        String normalizedEmail = normalizeEmail(request.email());
        String keycloakId;
        try {
            keycloakId = keycloakAuthClient.createUser(normalizedEmail, request.password());
        } catch (RuntimeException ex) {
            auditLogger.registerFailed(normalizedEmail, ex.getClass().getSimpleName());
            throw ex;
        }

        try {
            KeycloakTokenResponse tokens = keycloakAuthClient.passwordGrant(normalizedEmail, request.password());
            auditLogger.registerSuccess(keycloakId, normalizedEmail);
            return new AuthResponse(
                    tokens.accessToken(),
                    tokens.refreshToken(),
                    tokens.expiresIn(),
                    keycloakId,
                    normalizedEmail
            );
        } catch (RuntimeException ex) {
            keycloakAuthClient.deleteUserSafely(keycloakId);
            auditLogger.registerFailed(normalizedEmail, ex.getClass().getSimpleName());
            throw ex;
        }
    }

    @Override
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = normalizeEmail(request.email());
        KeycloakTokenResponse tokens;
        try {
            tokens = keycloakAuthClient.passwordGrant(normalizedEmail, request.password());
        } catch (RuntimeException ex) {
            auditLogger.loginFailed(normalizedEmail, ex.getClass().getSimpleName());
            throw ex;
        }

        Jwt decoded = decodeAccessToken(tokens.accessToken());
        String keycloakId = extractSubject(decoded);
        String email = extractEmail(decoded, normalizedEmail);

        auditLogger.loginSuccess(keycloakId, email);
        return new AuthResponse(
                tokens.accessToken(),
                tokens.refreshToken(),
                tokens.expiresIn(),
                keycloakId,
                email
        );
    }

    @Override
    public AuthResponse refreshToken(RefreshTokenRequest request) {
        KeycloakTokenResponse tokens = keycloakAuthClient.refreshGrant(request.refreshToken());
        Jwt decoded = decodeAccessToken(tokens.accessToken());

        String keycloakId = extractSubject(decoded);
        String email = extractEmail(decoded, "");
        String nextRefreshToken = (tokens.refreshToken() != null && !tokens.refreshToken().isBlank())
                ? tokens.refreshToken()
                : request.refreshToken();

        auditLogger.refreshSuccess(keycloakId);
        return new AuthResponse(
                tokens.accessToken(),
                nextRefreshToken,
                tokens.expiresIn(),
                keycloakId,
                email
        );
    }

    @Override
    public void logout(LogoutRequest request) {
        keycloakAuthClient.logout(request.refreshToken());
        auditLogger.logoutSuccess();
    }

    @Override
    public void logoutAllSessions() {
        Jwt jwt = getCurrentJwt();
        String keycloakId = extractSubject(jwt);

        Instant revokedBefore = Instant.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(1);
        keycloakAuthClient.revokeAllSessions(keycloakId);
        internalCleanupClient.revokeCoreUserTokens(keycloakId, revokedBefore);
        auditLogger.logoutAllSuccess(keycloakId);
    }

    @Override
    public AuthResponse changePassword(ChangePasswordRequest request) {
        if (request.currentPassword().equals(request.newPassword())) {
            throw new BusinessValidationException("Новый пароль должен отличаться от текущего");
        }

        Jwt jwt = getCurrentJwt();
        String keycloakId = extractSubject(jwt);
        String email = requireCurrentEmail(jwt);

        verifyCurrentPassword(email, request.currentPassword(), "Неверный текущий пароль");

        keycloakAuthClient.resetPassword(keycloakId, request.newPassword());
        keycloakAuthClient.revokeAllSessions(keycloakId);

        KeycloakTokenResponse freshTokens = keycloakAuthClient.passwordGrant(email, request.newPassword());
        Instant revokedBefore = resolveIssuedAtOrNow(freshTokens.accessToken());
        internalCleanupClient.revokeCoreUserTokens(keycloakId, revokedBefore);
        auditLogger.passwordChanged(keycloakId);

        return new AuthResponse(
                freshTokens.accessToken(),
                freshTokens.refreshToken(),
                freshTokens.expiresIn(),
                keycloakId,
                email
        );
    }

    @Override
    public void requestPasswordReset(ForgotPasswordRequest request) {
        String normalizedEmail = normalizeEmail(request.email());
        keycloakAuthClient.findUserIdByEmail(normalizedEmail)
                .ifPresent(keycloakAuthClient::sendResetPasswordEmail);
        auditLogger.passwordResetRequested(normalizedEmail);
    }

    @Override
    public void deleteCurrentAccount(DeleteAccountRequest request) {
        if (hasRole("ROLE_ADMIN")) {
            throw new BusinessValidationException("Администратор не может удалить собственный аккаунт");
        }

        Jwt jwt = getCurrentJwt();
        String keycloakId = extractSubject(jwt);
        String email = requireCurrentEmail(jwt);

        verifyCurrentPassword(email, request.password(), "Неверный пароль для подтверждения удаления аккаунта");

        userDeletionOrchestrator.deleteUserAccount(keycloakId);
        auditLogger.selfAccountDeleted(keycloakId);
    }

    private void verifyCurrentPassword(String email, String password, String failureMessage) {
        KeycloakTokenResponse tempTokens;
        try {
            tempTokens = keycloakAuthClient.passwordGrant(email, password);
        } catch (InvalidCredentialsException ex) {
            throw new InvalidCredentialsException(failureMessage, ex);
        }
        keycloakAuthClient.logoutSafely(tempTokens.refreshToken());
    }

    private boolean hasRole(String roleAuthority) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || authentication.getAuthorities() == null) {
            return false;
        }
        return authentication.getAuthorities().stream()
                .anyMatch(a -> roleAuthority.equals(a.getAuthority()));
    }

    private Jwt getCurrentJwt() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Jwt jwt) {
            return jwt;
        }
        throw new IllegalStateException("Текущий пользователь не аутентифицирован через JWT");
    }

    private String requireCurrentEmail(Jwt jwt) {
        String email = extractEmail(jwt, "");
        if (email.isBlank()) {
            throw new BusinessValidationException("В токене пользователя отсутствует email");
        }
        return email;
    }

    private Jwt decodeAccessToken(String accessToken) {
        try {
            return jwtDecoder.decode(accessToken);
        } catch (JwtException ex) {
            log.error("Не удалось проверить подпись/claims выданного access-токена: {}", ex.getMessage());
            throw new DownstreamServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "Получен некорректный токен от провайдера аутентификации",
                    ex
            );
        }
    }

    private String extractSubject(Jwt jwt) {
        String subject = jwt.getSubject();
        if (subject == null || subject.isBlank()) {
            throw new DownstreamServiceException(
                    HttpStatus.BAD_GATEWAY,
                    "В выданном токене отсутствует идентификатор пользователя (sub)"
            );
        }
        return subject.trim();
    }

    private String extractEmail(Jwt jwt, String fallback) {
        String email = jwt.getClaimAsString("email");
        if (email != null && !email.isBlank()) {
            return email.trim().toLowerCase(Locale.ROOT);
        }
        String preferredUsername = jwt.getClaimAsString("preferred_username");
        if (preferredUsername != null && !preferredUsername.isBlank()) {
            return preferredUsername.trim().toLowerCase(Locale.ROOT);
        }
        return fallback;
    }

    private Instant resolveIssuedAtOrNow(String accessToken) {
        try {
            Jwt decoded = jwtDecoder.decode(accessToken);
            if (decoded != null && decoded.getIssuedAt() != null) {
                return decoded.getIssuedAt();
            }
        } catch (JwtException ex) {
            log.warn("Не удалось извлечь iat из нового токена при смене пароля: {}", ex.getMessage());
        }
        return Instant.now().truncatedTo(ChronoUnit.SECONDS);
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
