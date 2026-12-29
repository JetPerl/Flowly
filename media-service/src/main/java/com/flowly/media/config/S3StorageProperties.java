package com.flowly.media.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties(prefix = "app.storage.s3")
public record S3StorageProperties(
        String endpoint,
        String region,
        String bucket,
        String accessKey,
        String secretKey,
        boolean autoCreateBucket,
        Duration connectTimeout,
        Duration readTimeout
) {
    public S3StorageProperties {
        endpoint = (endpoint == null || endpoint.isBlank()) ? "http://localhost:9000" : endpoint.trim().replaceAll("/+$", "");
        region = (region == null || region.isBlank()) ? "us-east-1" : region.trim();
        bucket = (bucket == null || bucket.isBlank()) ? "flowly-media" : bucket.trim();
        connectTimeout = connectTimeout != null ? connectTimeout : Duration.ofSeconds(5);
        readTimeout = readTimeout != null ? readTimeout : Duration.ofSeconds(15);
    }
}

