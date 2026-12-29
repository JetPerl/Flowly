package com.flowly.media.storage;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Тесты подписи AWS SigV4 (AwsSigV4Signer)")
class AwsSigV4SignerTest {

    @Test
    @DisplayName("Генерирует детерминированный заголовок Authorization AWS4-HMAC-SHA256 и x-amz-content-sha256")
    void sign_producesDeterministicSigV4Headers() {
        URI uri = URI.create("http://minio:9000/flowly-media/receipt/user-1/file.jpg");
        byte[] body = "hello".getBytes(StandardCharsets.UTF_8);
        Instant now = Instant.parse("2026-12-29T12:00:00Z");

        Map<String, String> h1 = AwsSigV4Signer.sign(
                "PUT", uri, body, "us-east-1", "access", "secret", Map.of("Content-Type", "image/jpeg"), now
        );
        Map<String, String> h2 = AwsSigV4Signer.sign(
                "PUT", uri, body, "us-east-1", "access", "secret", Map.of("Content-Type", "image/jpeg"), now
        );
        Map<String, String> hOther = AwsSigV4Signer.sign(
                "PUT", uri, "other".getBytes(StandardCharsets.UTF_8), "us-east-1", "access", "secret", Map.of("Content-Type", "image/jpeg"), now
        );

        assertEquals(h1.get("Authorization"), h2.get("Authorization"));
        assertNotEquals(h1.get("Authorization"), hOther.get("Authorization"));
        assertTrue(h1.get("Authorization").startsWith("AWS4-HMAC-SHA256 Credential=access/20261229/us-east-1/s3/aws4_request"));
        assertTrue(h1.get("Authorization").contains("SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date"));
        assertEquals("20261229T120000Z", h1.get("x-amz-date"));
        assertEquals(AwsSigV4Signer.sha256Hex(body), h1.get("x-amz-content-sha256"));
    }
}

