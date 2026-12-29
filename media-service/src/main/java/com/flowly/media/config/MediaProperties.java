package com.flowly.media.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public record MediaProperties(
        long maxReceiptBytes,
        long maxAvatarBytes,
        int maxReceiptDimension,
        int maxAvatarDimension,
        int pendingTtlHours,
        long cleanupIntervalMs
) {
    public MediaProperties {
        maxReceiptBytes = maxReceiptBytes > 0 ? maxReceiptBytes : 10L * 1024L * 1024L;
        maxAvatarBytes = maxAvatarBytes > 0 ? maxAvatarBytes : 5L * 1024L * 1024L;
        maxReceiptDimension = maxReceiptDimension > 0 ? maxReceiptDimension : 2048;
        maxAvatarDimension = maxAvatarDimension > 0 ? maxAvatarDimension : 1024;
        pendingTtlHours = pendingTtlHours > 0 ? pendingTtlHours : 24;
        cleanupIntervalMs = cleanupIntervalMs > 0 ? cleanupIntervalMs : 3_600_000L;
    }
}

