package com.flowly.auth.client;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.flowly.auth.config.KeycloakProperties;
import com.flowly.auth.exception.AccountDisabledException;
import com.flowly.auth.exception.ConflictException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.InvalidCredentialsException;
import com.flowly.auth.exception.InvalidRequestException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * HTTP-клиент для взаимодействия с OIDC и Admin REST API Keycloak 26.
 */
@Component
@Slf4j
public class KeycloakAuthClient {

    private static final String AUTH_UNAVAILABLE_MESSAGE =
            "Сервис аутентификации временно недоступен. Попробуйте чуть позже";
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
            new ParameterizedTypeReference<>() {};

    private final RestClient keycloakRestClient;
    private final KeycloakServiceAccountTokenProvider tokenProvider;
    private final ObjectMapper objectMapper;
    private final String tokenPath;
    private final String logoutPath;
    private final String adminUsersPath;
    private final String clientId;
    private final String clientSecret;
    private final boolean emailVerifiedOnRegister;

    public KeycloakAuthClient(
            @Qualifier("keycloakRestClient") RestClient keycloakRestClient,
            KeycloakServiceAccountTokenProvider tokenProvider,
            ObjectMapper objectMapper,
            KeycloakProperties props
    ) {
        this.keycloakRestClient = keycloakRestClient;
        this.tokenProvider = tokenProvider;
        this.objectMapper = objectMapper;
        this.tokenPath = "/realms/" + props.realm() + "/protocol/openid-connect/token";
        this.logoutPath = "/realms/" + props.realm() + "/protocol/openid-connect/logout";
        this.adminUsersPath = "/admin/realms/" + props.realm() + "/users";
        this.clientId = props.clientId();
        this.clientSecret = props.clientSecret();
        this.emailVerifiedOnRegister = props.emailVerifiedOnRegister();
    }

    public KeycloakTokenResponse passwordGrant(String email, String password) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "password");
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("username", email);
        form.add("password", password);

        try {
            return executeTokenRequest(form);
        } catch (RestClientResponseException ex) {
            throw mapTokenError(ex, "Неверный адрес электронной почты или пароль");
        } catch (RestClientException ex) {
            log.error("Сетевая ошибка при обращении к Keycloak password grant: {}", ex.getMessage());
            throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
        }
    }

    public KeycloakTokenResponse refreshGrant(String refreshToken) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "refresh_token");
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("refresh_token", refreshToken);

        try {
            return executeTokenRequest(form);
        } catch (RestClientResponseException ex) {
            throw mapTokenError(ex, "Недействительный или истекший refresh токен");
        } catch (RestClientException ex) {
            log.error("Сетевая ошибка при обращении к Keycloak refresh grant: {}", ex.getMessage());
            throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
        }
    }

    public void logout(String refreshToken) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        form.add("refresh_token", refreshToken);

        try {
            RestClient.RequestBodySpec request = keycloakRestClient.post()
                    .uri(logoutPath)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED);
            applyForwardedFor(request);
            request.body(form).retrieve().toBodilessEntity();
        } catch (RestClientResponseException ex) {
            KeycloakErrorPayload err = parseKeycloakError(ex.getResponseBodyAsString());
            if (ex.getStatusCode().value() == HttpStatus.BAD_REQUEST.value()
                    && "invalid_grant".equalsIgnoreCase(err.error())) {
                log.debug("Refresh токен уже отозван или истёк при logout");
                return;
            }
            if (isClientAuthFailure(ex, err) || ex.getStatusCode().is5xxServerError()) {
                log.error("Ошибка Keycloak при logout: status={}, error={}", ex.getStatusCode(), err.error());
                throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
            }
            throw new InvalidCredentialsException("Недействительный refresh токен для завершения сессии", ex);
        } catch (RestClientException ex) {
            log.error("Сетевая ошибка при обращении к Keycloak logout: {}", ex.getMessage());
            throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
        }
    }

    public void logoutSafely(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            return;
        }
        try {
            logout(refreshToken);
        } catch (Exception ex) {
            log.warn("Не удалось отозвать временную сессию проверки пароля в Keycloak: {}", ex.getMessage());
        }
    }

    public String createUser(String email, String password) {
        String localPart = email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
        Map<String, Object> payload = Map.of(
                "username", email,
                "email", email,
                "firstName", localPart,
                "lastName", "User",
                "enabled", true,
                "emailVerified", emailVerifiedOnRegister,
                "requiredActions", List.of(),
                "credentials", List.of(Map.of(
                        "type", "password",
                        "value", password,
                        "temporary", false
                ))
        );

        return executeAdminCall(adminToken -> {
            try {
                ResponseEntity<Void> response = keycloakRestClient.post()
                        .uri(adminUsersPath)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(payload)
                        .retrieve()
                        .toBodilessEntity();

                URI location = response.getHeaders().getLocation();
                if (location == null) {
                    throw new DownstreamServiceException(
                            HttpStatus.BAD_GATEWAY,
                            "Keycloak не вернул Location с ID созданного пользователя"
                    );
                }
                String path = location.getPath();
                return path.substring(path.lastIndexOf('/') + 1);
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() == HttpStatus.CONFLICT.value()) {
                    throw new ConflictException("Пользователь с адресом " + email + " уже зарегистрирован");
                }
                if (ex.getStatusCode().value() == HttpStatus.BAD_REQUEST.value()) {
                    throw mapAdminBadRequest(ex, "Некорректные данные пользователя или пароль не соответствует политике безопасности");
                }
                throw ex;
            }
        });
    }

    public void resetPassword(String keycloakId, String newPassword) {
        Map<String, Object> payload = Map.of(
                "type", "password",
                "value", newPassword,
                "temporary", false
        );

        executeAdminCall(adminToken -> {
            try {
                keycloakRestClient.put()
                        .uri(adminUsersPath + "/{id}/reset-password", keycloakId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(payload)
                        .retrieve()
                        .toBodilessEntity();
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() == HttpStatus.BAD_REQUEST.value()) {
                    throw mapAdminBadRequest(ex, "Новый пароль не соответствует требованиям политики безопасности");
                }
                throw ex;
            }
            return null;
        });
    }

    public void revokeAllSessions(String keycloakId) {
        executeAdminCall(adminToken -> {
            try {
                keycloakRestClient.post()
                        .uri(adminUsersPath + "/{id}/logout", keycloakId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .retrieve()
                        .toBodilessEntity();
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() != HttpStatus.NOT_FOUND.value()) {
                    throw ex;
                }
            }
            return null;
        });
    }

    public Optional<String> findUserIdByEmail(String email) {
        return executeAdminCall(adminToken -> {
            List<Map<String, Object>> users = keycloakRestClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path(adminUsersPath)
                            .queryParam("email", email)
                            .queryParam("exact", true)
                            .build())
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .retrieve()
                    .body(new org.springframework.core.ParameterizedTypeReference<>() {});
            if (users == null || users.isEmpty()) {
                return Optional.empty();
            }
            Map<String, Object> first = users.get(0);
            if (first == null || Boolean.FALSE.equals(first.get("enabled"))) {
                return Optional.empty();
            }
            Object id = first.get("id");
            if (id instanceof String idStr && !idStr.isBlank()) {
                return Optional.of(idStr);
            }
            return Optional.empty();
        });
    }

    public void sendResetPasswordEmail(String keycloakId) {
        executeAdminCall(adminToken -> {
            try {
                keycloakRestClient.put()
                        .uri(adminUsersPath + "/{id}/execute-actions-email", keycloakId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(java.util.List.of("UPDATE_PASSWORD"))
                        .retrieve()
                        .toBodilessEntity();
            } catch (RestClientResponseException ex) {
                int code = ex.getStatusCode().value();
                if (code == HttpStatus.NOT_FOUND.value()) {
                    return null;
                }
                if (code == HttpStatus.INTERNAL_SERVER_ERROR.value()) {
                    log.error("Keycloak не смог отправить письмо сброса пароля (проверьте SMTP): keycloakId={}, body={}",
                            keycloakId, ex.getResponseBodyAsString());
                    throw new DownstreamServiceException(
                            HttpStatus.SERVICE_UNAVAILABLE,
                            "Сервис отправки писем временно недоступен. Попробуйте позже или обратитесь в поддержку.",
                            ex
                    );
                }
                throw ex;
            }
            return null;
        });
    }

    public Optional<Map<String, Object>> getUserRepresentation(String keycloakId) {
        return executeAdminCall(adminToken -> {
            try {
                Map<String, Object> body = keycloakRestClient.get()
                        .uri(adminUsersPath + "/{id}", keycloakId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .retrieve()
                        .body(MAP_TYPE);
                return Optional.ofNullable(body);
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                    return Optional.empty();
                }
                throw ex;
            }
        });
    }

    /**
     * Безопасно отключает учётную запись (сохраняя все существующие поля/атрибуты) и немедленно
     * отзывает все активные сессии пользователя в Keycloak.
     */
    public void disableUserAndRevokeSessions(String keycloakId, Map<String, Object> existingRepresentation) {
        Map<String, Object> updated = new LinkedHashMap<>(existingRepresentation);
        updated.put("enabled", false);

        executeAdminCall(adminToken -> {
            keycloakRestClient.put()
                    .uri(adminUsersPath + "/{id}", keycloakId)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(updated)
                    .retrieve()
                    .toBodilessEntity();
            return null;
        });

        revokeAllSessions(keycloakId);
    }

    public void deleteUser(String keycloakId) {
        executeAdminCall(adminToken -> {
            try {
                keycloakRestClient.delete()
                        .uri(adminUsersPath + "/{id}", keycloakId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .retrieve()
                        .toBodilessEntity();
            } catch (RestClientResponseException ex) {
                if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                    log.warn("Пользователь keycloakId={} уже отсутствует в Keycloak", keycloakId);
                    return null;
                }
                throw ex;
            }
            return null;
        });
    }

    public void deleteUserSafely(String keycloakId) {
        try {
            deleteUser(keycloakId);
        } catch (Exception ex) {
            log.warn("Не удалось откатить пользователя keycloakId={} в Keycloak: {}", keycloakId, ex.getMessage());
        }
    }

    private KeycloakTokenResponse executeTokenRequest(MultiValueMap<String, String> form) {
        RestClient.RequestBodySpec request = keycloakRestClient.post()
                .uri(tokenPath)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED);
        applyForwardedFor(request);

        KeycloakTokenResponse response = request
                .body(form)
                .retrieve()
                .body(KeycloakTokenResponse.class);

        if (response == null || response.accessToken() == null || response.accessToken().isBlank()) {
            throw new DownstreamServiceException(HttpStatus.BAD_GATEWAY, AUTH_UNAVAILABLE_MESSAGE);
        }
        return response;
    }

    private <T> T executeAdminCall(Function<String, T> action) {
        return executeAdminCallWithRetry(action, true);
    }

    private <T> T executeAdminCallWithRetry(Function<String, T> action, boolean allowAuthRetry) {
        String adminToken = tokenProvider.getAccessToken();
        try {
            return action.apply(adminToken);
        } catch (RestClientResponseException ex) {
            if (allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("Keycloak Admin API вернул 401; сбрасываем кэш сервисного токена и повторяем запрос");
                tokenProvider.invalidate();
                return executeAdminCallWithRetry(action, false);
            }
            log.error("Ошибка Keycloak Admin API: status={}, body={}", ex.getStatusCode(), ex.getResponseBodyAsString());
            throw new DownstreamServiceException(HttpStatus.BAD_GATEWAY, AUTH_UNAVAILABLE_MESSAGE, ex);
        } catch (RestClientException ex) {
            log.error("Сетевая ошибка при обращении к Keycloak Admin API: {}", ex.getMessage());
            throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
        }
    }

    private RuntimeException mapTokenError(RestClientResponseException ex, String invalidCredentialsMessage) {
        KeycloakErrorPayload err = parseKeycloakError(ex.getResponseBodyAsString());
        if (isClientAuthFailure(ex, err) || ex.getStatusCode().is5xxServerError()) {
            log.error("Критическая ошибка конфигурации/доступности Keycloak: status={}, error={}, desc={}",
                    ex.getStatusCode(), err.error(), err.errorDescription());
            return new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, AUTH_UNAVAILABLE_MESSAGE, ex);
        }

        String description = err.errorDescription() != null
                ? err.errorDescription().toLowerCase(Locale.ROOT)
                : "";
        if ("invalid_grant".equalsIgnoreCase(err.error())
                && (description.contains("disabled") || description.contains("locked") || description.contains("not fully set up"))) {
            return new AccountDisabledException("Учётная запись заблокирована или требует подтверждения");
        }

        return new InvalidCredentialsException(invalidCredentialsMessage, ex);
    }

    private InvalidRequestException mapAdminBadRequest(RestClientResponseException ex, String fallbackMessage) {
        String body = ex.getResponseBodyAsString();
        log.warn("Keycloak Admin API отклонил запрос с 400 Bad Request: {}", body);
        if (body != null && !body.isBlank()) {
            try {
                JsonNode root = objectMapper.readTree(body);
                String errorMessage = root.hasNonNull("errorMessage") ? root.get("errorMessage").asString() : null;
                if (errorMessage != null && !errorMessage.isBlank() && errorMessage.length() <= 180) {
                    String lower = errorMessage.toLowerCase(Locale.ROOT);
                    if (lower.contains("password")) {
                        return new InvalidRequestException("Пароль не соответствует политике безопасности (8–72 символа, латинские буквы и минимум 1 цифра)", ex);
                    }
                    if (lower.contains("email")) {
                        return new InvalidRequestException("Некорректный адрес электронной почты", ex);
                    }
                }
            } catch (Exception ignored) {
                // используем fallback-сообщение
            }
        }
        return new InvalidRequestException(fallbackMessage, ex);
    }

    private boolean isClientAuthFailure(RestClientResponseException ex, KeycloakErrorPayload err) {
        String errorCode = err.error() != null ? err.error().toLowerCase(Locale.ROOT) : "";
        return "invalid_client".equals(errorCode)
                || "unauthorized_client".equals(errorCode)
                || (ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value() && !"invalid_grant".equals(errorCode));
    }

    private KeycloakErrorPayload parseKeycloakError(String responseBody) {
        if (responseBody == null || responseBody.isBlank()) {
            return new KeycloakErrorPayload(null, null);
        }
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            String error = root.hasNonNull("error") ? root.get("error").asString() : null;
            String description = root.hasNonNull("error_description") ? root.get("error_description").asString() : null;
            return new KeycloakErrorPayload(error, description);
        } catch (Exception ignored) {
            return new KeycloakErrorPayload(null, null);
        }
    }

    private void applyForwardedFor(RestClient.RequestBodySpec request) {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs)) {
            return;
        }
        HttpServletRequest incoming = attrs.getRequest();
        String forwardedFor = incoming.getHeader("X-Forwarded-For");
        String clientIp = (forwardedFor != null && !forwardedFor.isBlank())
                ? forwardedFor
                : incoming.getRemoteAddr();
        if (clientIp != null && !clientIp.isBlank()) {
            request.header("X-Forwarded-For", clientIp);
        }
    }

    public record KeycloakTokenResponse(
            @JsonProperty("access_token") String accessToken,
            @JsonProperty("refresh_token") String refreshToken,
            @JsonProperty("expires_in") Long expiresIn
    ) {
    }

    private record KeycloakErrorPayload(String error, String errorDescription) {
    }
}
