package com.flowly.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "keycloak")
public record KeycloakProperties(
        String serverUrl,
        String realm,
        String clientId,
        String clientSecret,
        String expectedAudience,
        String serviceAccountScope,
        boolean emailVerifiedOnRegister,
        boolean requireClientSecret,
        Duration connectTimeout,
        Duration readTimeout
) {
    public KeycloakProperties {
        connectTimeout = connectTimeout != null ? connectTimeout : Duration.ofSeconds(3);
        readTimeout = readTimeout != null ? readTimeout : Duration.ofSeconds(8);
    }
}
