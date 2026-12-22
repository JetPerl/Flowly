package com.flowly.api.client;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.Map;

/**
 * Thread-safe cached OAuth2 client_credentials token provider for internal M2M calls
 * authenticated via Keycloak service accounts.
 */
@Component
@Slf4j
public class KeycloakServiceAccountTokenProvider {

    private static final long EXPIRY_SAFETY_MARGIN_SECONDS = 30L;

    private final RestClient restClient;
    private final String tokenUri;
    private final String clientId;
    private final String clientSecret;

    private volatile String cachedToken;
    private volatile Instant expiresAt = Instant.EPOCH;

    public KeycloakServiceAccountTokenProvider(
            RestClient restClient,
            @Value("${keycloak.server-url}") String serverUrl,
            @Value("${keycloak.realm}") String realm,
            @Value("${keycloak.client-id}") String clientId,
            @Value("${keycloak.client-secret}") String clientSecret
    ) {
        this.restClient = restClient;
        this.tokenUri = serverUrl + "/realms/" + realm + "/protocol/openid-connect/token";
        this.clientId = clientId;
        this.clientSecret = clientSecret;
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

        Map<?, ?> response = restClient.post()
                .uri(tokenUri)
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);

        if (response == null || response.get("access_token") == null) {
            throw new IllegalStateException("Не удалось получить сервисный токен от Keycloak");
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
        log.debug("Fetched Keycloak M2M service token (client={}, ttl={}s)", clientId, ttl);
        return accessToken;
    }
}

