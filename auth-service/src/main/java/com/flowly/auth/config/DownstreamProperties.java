package com.flowly.auth.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "app.downstream")
public record DownstreamProperties(
        String coreServiceUrl,
        String analyticsServiceUrl,
        boolean analyticsCleanupEnabled,
        Duration connectTimeout,
        Duration readTimeout
) {
    public DownstreamProperties {
        connectTimeout = connectTimeout != null ? connectTimeout : Duration.ofSeconds(3);
        readTimeout = readTimeout != null ? readTimeout : Duration.ofSeconds(10);
    }
}

