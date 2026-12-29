package com.flowly.media.storage;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * Подписывает HTTP-запросы к S3-совместимым хранилищам (MinIO, AWS S3, Cloudflare R2, Yandex Object Storage)
 * по стандарту AWS Signature Version 4 (AWS4-HMAC-SHA256).
 */
public final class AwsSigV4Signer {

    private static final String ALGORITHM = "AWS4-HMAC-SHA256";
    private static final String SERVICE = "s3";
    private static final DateTimeFormatter AMZ_DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DATE_STAMP_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMdd").withZone(ZoneOffset.UTC);
    private static final HexFormat HEX = HexFormat.of();

    private AwsSigV4Signer() {
    }

    public static Map<String, String> sign(
            String method,
            URI uri,
            byte[] payload,
            String region,
            String accessKey,
            String secretKey,
            Map<String, String> extraHeaders,
            Instant now
    ) {
        String amzDate = AMZ_DATE_FORMAT.format(now);
        String dateStamp = DATE_STAMP_FORMAT.format(now);
        String payloadHash = sha256Hex(payload != null ? payload : new byte[0]);
        String host = buildHostHeader(uri);

        TreeMap<String, String> canonicalHeadersMap = new TreeMap<>();
        canonicalHeadersMap.put("host", host);
        canonicalHeadersMap.put("x-amz-content-sha256", payloadHash);
        canonicalHeadersMap.put("x-amz-date", amzDate);
        if (extraHeaders != null) {
            extraHeaders.forEach((k, v) -> {
                if (k != null && v != null && !v.isBlank()) {
                    canonicalHeadersMap.put(k.trim().toLowerCase(), v.trim());
                }
            });
        }

        StringBuilder canonicalHeaders = new StringBuilder();
        StringBuilder signedHeaders = new StringBuilder();
        for (Map.Entry<String, String> entry : canonicalHeadersMap.entrySet()) {
            canonicalHeaders.append(entry.getKey()).append(':').append(entry.getValue()).append('\n');
            if (!signedHeaders.isEmpty()) {
                signedHeaders.append(';');
            }
            signedHeaders.append(entry.getKey());
        }

        String canonicalUri = uri.getRawPath();
        if (canonicalUri == null || canonicalUri.isEmpty()) {
            canonicalUri = "/";
        }
        String canonicalQuery = uri.getRawQuery() != null ? uri.getRawQuery() : "";

        String canonicalRequest = method + "\n"
                + canonicalUri + "\n"
                + canonicalQuery + "\n"
                + canonicalHeaders + "\n"
                + signedHeaders + "\n"
                + payloadHash;

        String credentialScope = dateStamp + "/" + region + "/" + SERVICE + "/aws4_request";
        String stringToSign = ALGORITHM + "\n"
                + amzDate + "\n"
                + credentialScope + "\n"
                + sha256Hex(canonicalRequest.getBytes(StandardCharsets.UTF_8));

        byte[] signingKey = deriveSigningKey(secretKey, dateStamp, region);
        String signature = HEX.formatHex(hmacSha256(signingKey, stringToSign));

        String authorization = ALGORITHM
                + " Credential=" + accessKey + "/" + credentialScope
                + ", SignedHeaders=" + signedHeaders
                + ", Signature=" + signature;

        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("x-amz-date", amzDate);
        headers.put("x-amz-content-sha256", payloadHash);
        headers.put("Authorization", authorization);
        if (extraHeaders != null) {
            extraHeaders.forEach((k, v) -> {
                if (k != null && v != null && !v.isBlank()) {
                    headers.put(k, v);
                }
            });
        }
        return headers;
    }

    public static String sha256Hex(byte[] data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HEX.formatHex(md.digest(data));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 недоступен", ex);
        }
    }

    private static byte[] deriveSigningKey(String secretKey, String dateStamp, String region) {
        byte[] kSecret = ("AWS4" + secretKey).getBytes(StandardCharsets.UTF_8);
        byte[] kDate = hmacSha256(kSecret, dateStamp);
        byte[] kRegion = hmacSha256(kDate, region);
        byte[] kService = hmacSha256(kRegion, SERVICE);
        return hmacSha256(kService, "aws4_request");
    }

    private static byte[] hmacSha256(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            throw new IllegalStateException("HMAC-SHA256 недоступен", ex);
        }
    }

    private static String buildHostHeader(URI uri) {
        int port = uri.getPort();
        boolean isDefault = port == -1
                || ("http".equalsIgnoreCase(uri.getScheme()) && port == 80)
                || ("https".equalsIgnoreCase(uri.getScheme()) && port == 443);
        return isDefault ? uri.getHost() : uri.getHost() + ":" + port;
    }
}

