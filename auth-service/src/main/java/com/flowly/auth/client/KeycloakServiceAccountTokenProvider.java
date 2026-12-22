package com.flowly.auth.client;

import com.flowly.auth.config.KeycloakProperties;
import com.flowly.auth.exception.DownstreamServiceException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.Instant;
import java.util.Map;

/**
 * Потокобезопасный кэширующий провайдер OAuth2 client_credentials токенов для Keycloak Admin API
 * и межсервисных M2M вызовов (INTERNAL_SERVICE).
 */
@Component
@Slf4j
public class KeycloakServiceAccountTokenProvider {

    private static final long EXPIRY_SAFETY_MARGIN_SECONDS = 30L;

    private final RestClient keycloakRestClient;
    private final String tokenPath;
    private final String clientId;
    private final String clientSecret;
    private final String serviceAccountScope;

    private volatile String cachedToken;
    private volatile Instant expiresAt = Instant.EPOCH;

    public KeycloakServiceAccountTokenProvider(
            @Qualifier("keycloakRestClient") RestClient keycloakRestClient,
            KeycloakProperties props
    ) {
        this.keycloakRestClient = keycloakRestClient;
        this.tokenPath = "/realms/" + props.realm() + "/protocol/openid-connect/token";
        this.clientId = props.clientId();
        this.clientSecret = props.clientSecret();
        this.serviceAccountScope = props.serviceAccountScope() != null ? props.serviceAccountScope().trim() : "";
    }

    public String getAccessToken() {
        Instant now = Instant.now();
        String token = cachedToken;
        if (token != null && now.isBefore(expiresAt)) {
            return token;
        }
        synchronized (this) {
            now = Instant.now();
            if (cachedToken != null && now.isBefore(expiresAt)) {
                return cachedToken;
            }
            return fetchAndCacheToken();
        }
    }

    public synchronized void invalidate() {
        this.cachedToken = null;
        this.expiresAt = Instant.EPOCH;
    }

    private String fetchAndCacheToken() {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "client_credentials");
        form.add("client_id", clientId);
        form.add("client_secret", clientSecret);
        if (!serviceAccountScope.isEmpty()) {
            form.add("scope", serviceAccountScope);
        }

        Map<?, ?> response;
        try {
            response = keycloakRestClient.post()
                    .uri(tokenPath)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(Map.class);
        } catch (RestClientException ex) {
            log.error("Не удалось получить сервисный токен от Keycloak (client={}): {}", clientId, ex.getMessage());
            throw new DownstreamServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Сервис аутентификации временно недоступен. Попробуйте чуть позже",
                    ex
            );
        }

        if (response == null || response.get("access_token") == null) {
            log.error("Пустой ответ от Keycloak при получении сервисного токена (client={})", clientId);
            throw new DownstreamServiceException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Сервис аутентификации временно недоступен. Попробуйте чуть позже"
            );
        }

        String accessToken = response.get("access_token").toString();
        long expiresIn = 60L;
        Object rawExpires = response.get("expires_in");
        if (rawExpires instanceof Number num) {
            expiresIn = num.longValue();
        }
        long ttl = Math.max(10L, expiresIn - EXPIRY_SAFETY_MARGIN_SECONDS);

        this.cachedToken = accessToken;
        this.expiresAt = Instant.now().plusSeconds(ttl);
        log.debug("Получен сервисный токен Keycloak (client={}, ttl={}s)", clientId, ttl);
        return accessToken;
    }
}

