package com.flowly.currency.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "app.rates")
public record RatesProperties(
        String baseCurrency,
        boolean syncOnStartup,
        long refreshIntervalMs,
        long initialDelayMs,
        String nbrbDailyUrl,
        String nbrbMonthlyUrl,
        String nbrbDynamicsUrl,
        String openErApiUrl,
        Duration connectTimeout,
        Duration readTimeout
) {
    public RatesProperties {
        baseCurrency = (baseCurrency == null || baseCurrency.isBlank()) ? "BYN" : baseCurrency.trim().toUpperCase();
        nbrbDynamicsUrl = (nbrbDynamicsUrl == null || nbrbDynamicsUrl.isBlank())
                ? "https://api.nbrb.by/exrates/rates/dynamics"
                : nbrbDynamicsUrl.trim();
        connectTimeout = connectTimeout != null ? connectTimeout : Duration.ofSeconds(5);
        readTimeout = readTimeout != null ? readTimeout : Duration.ofSeconds(10);
    }
}

