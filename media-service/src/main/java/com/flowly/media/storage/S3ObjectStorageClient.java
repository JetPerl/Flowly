package com.flowly.media.storage;

import com.flowly.media.config.S3StorageProperties;
import com.flowly.media.exception.StorageException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;

@Component
@Slf4j
public class S3ObjectStorageClient implements ObjectStorageClient {

    private final S3StorageProperties props;
    private final HttpClient httpClient;

    public S3ObjectStorageClient(S3StorageProperties props) {
        this.props = props;
        this.httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(props.connectTimeout())
                .build();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void initBucketOnStartup() {
        if (!props.autoCreateBucket()) {
            return;
        }
        try {
            ensureBucketExists();
        } catch (Exception ex) {
            log.warn("Не удалось проверить/создать S3 бакет '{}' при старте: {}", props.bucket(), ex.getMessage());
        }
    }

    @Override
    public void ensureBucketExists() {
        URI bucketUri = URI.create(props.endpoint() + "/" + props.bucket());
        HttpResponse<byte[]> headResponse = send("HEAD", bucketUri, new byte[0], Map.of());
        if (headResponse.statusCode() >= 200 && headResponse.statusCode() < 300) {
            return;
        }
        if (headResponse.statusCode() != 404) {
            throw new StorageException("Ошибка проверки S3 бакета '" + props.bucket() + "': HTTP " + headResponse.statusCode());
        }
        HttpResponse<byte[]> putResponse = send("PUT", bucketUri, new byte[0], Map.of());
        int code = putResponse.statusCode();
        if ((code >= 200 && code < 300) || code == 409) {
            log.info("S3 бакет '{}' готов к работе", props.bucket());
            return;
        }
        throw new StorageException("Не удалось создать S3 бакет '" + props.bucket() + "': HTTP " + code);
    }

    @Override
    public void putObject(String key, byte[] content, String contentType) {
        URI objectUri = buildObjectUri(key);
        Map<String, String> extraHeaders = contentType != null && !contentType.isBlank()
                ? Map.of("Content-Type", contentType)
                : Map.of();
        HttpResponse<byte[]> response = send("PUT", objectUri, content, extraHeaders);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new StorageException("Не удалось сохранить объект '" + key + "' в S3: HTTP " + response.statusCode());
        }
    }

    @Override
    public Optional<byte[]> getObject(String key) {
        URI objectUri = buildObjectUri(key);
        HttpResponse<byte[]> response = send("GET", objectUri, new byte[0], Map.of());
        if (response.statusCode() == 404) {
            return Optional.empty();
        }
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new StorageException("Не удалось прочитать объект '" + key + "' из S3: HTTP " + response.statusCode());
        }
        return Optional.ofNullable(response.body());
    }

    @Override
    public void deleteObject(String key) {
        URI objectUri = buildObjectUri(key);
        HttpResponse<byte[]> response = send("DELETE", objectUri, new byte[0], Map.of());
        int status = response.statusCode();
        if ((status >= 200 && status < 300) || status == 404) {
            return;
        }
        throw new StorageException("Не удалось удалить объект '" + key + "' из S3: HTTP " + status);
    }

    private URI buildObjectUri(String key) {
        String normalizedKey = key.startsWith("/") ? key.substring(1) : key;
        return URI.create(props.endpoint() + "/" + props.bucket() + "/" + normalizedKey);
    }

    private HttpResponse<byte[]> send(String method, URI uri, byte[] payload, Map<String, String> extraHeaders) {
        try {
            Map<String, String> signedHeaders = AwsSigV4Signer.sign(
                    method,
                    uri,
                    payload,
                    props.region(),
                    props.accessKey(),
                    props.secretKey(),
                    extraHeaders,
                    Instant.now()
            );

            HttpRequest.BodyPublisher bodyPublisher = (payload != null && payload.length > 0)
                    ? HttpRequest.BodyPublishers.ofByteArray(payload)
                    : HttpRequest.BodyPublishers.noBody();

            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(uri)
                    .timeout(props.readTimeout())
                    .method(method, bodyPublisher);

            signedHeaders.forEach(builder::header);
            return httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofByteArray());
        } catch (StorageException ex) {
            throw ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new StorageException("Операция с S3 прервана", ex);
        } catch (Exception ex) {
            throw new StorageException("Ошибка обращения к S3-хранилищу: " + ex.getMessage(), ex);
        }
    }
}

