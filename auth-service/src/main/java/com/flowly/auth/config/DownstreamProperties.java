package com.flowly.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "app.downstream")
public record DownstreamProperties(
        String coreServiceUrl,
        String analyticsServiceUrl,
        boolean analyticsCleanupEnabled,
        String currencyServiceUrl,
        boolean currencyCleanupEnabled,
        String mediaServiceUrl,
        boolean mediaCleanupEnabled,
        Duration connectTimeout,
        Duration readTimeout
) {
    public DownstreamProperties {
        currencyServiceUrl = (currencyServiceUrl == null || currencyServiceUrl.isBlank())
                ? "http://localhost:8005"
                : currencyServiceUrl;
        mediaServiceUrl = (mediaServiceUrl == null || mediaServiceUrl.isBlank())
                ? "http://localhost:8007"
                : mediaServiceUrl;
        connectTimeout = connectTimeout != null ? connectTimeout : Duration.ofSeconds(3);
        readTimeout = readTimeout != null ? readTimeout : Duration.ofSeconds(10);
    }
}

