package com.flowly.api.client;

import com.flowly.api.exception.BusinessValidationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.UUID;

/**
 * M2M-клиент для работы с приватным хранилищем медиафайлов {@code media-service}.
 */
@Component
@Slf4j
public class MediaServiceClient {

    private static final String MEDIA_URL_PREFIX = "/api/v1/media/";

    private final RestClient restClient;
    private final KeycloakServiceAccountTokenProvider tokenProvider;
    private final boolean authEnabled;

    public MediaServiceClient(
            @Qualifier("mediaServiceRestClient") RestClient restClient,
            KeycloakServiceAccountTokenProvider tokenProvider,
            @Value("${app.media-service.auth-enabled:true}") boolean authEnabled
    ) {
        this.restClient = restClient;
        this.tokenProvider = tokenProvider;
        this.authEnabled = authEnabled;
    }

    public String uploadAvatar(String ownerKeycloakId, MultipartFile file) {
        if (ownerKeycloakId == null || ownerKeycloakId.isBlank()) {
            throw new BusinessValidationException("Не указан владелец аватара");
        }
        if (file == null || file.isEmpty()) {
            throw new BusinessValidationException("Файл аватара не может быть пустым");
        }

        byte[] content;
        try {
            content = file.getBytes();
        } catch (IOException ex) {
            throw new BusinessValidationException("Не удалось прочитать файл аватара");
        }
        String filename = file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank()
                ? file.getOriginalFilename()
                : "avatar.jpg";

        return executeUploadAvatar(ownerKeycloakId, content, filename, file.getContentType(), true);
    }

    public void attachMedia(String mediaUrl) {
        UUID id = extractMediaId(mediaUrl);
        if (id == null) {
            return;
        }
        try {
            executeAttach(id, true);
        } catch (Exception ex) {
            log.warn("Best-effort привязка медиафайла id={} в media-service не удалась: {}", id, ex.getMessage());
        }
    }

    public void deleteMediaSafely(String mediaUrl) {
        UUID id = extractMediaId(mediaUrl);
        if (id == null) {
            return;
        }
        try {
            executeDelete(id, true);
        } catch (Exception ex) {
            log.warn("Best-effort удаление медиафайла id={} в media-service не удалось: {}", id, ex.getMessage());
        }
    }

    public static UUID extractMediaId(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        String trimmed = url.trim();
        int idx = trimmed.indexOf(MEDIA_URL_PREFIX);
        if (idx < 0) {
            return null;
        }
        String rest = trimmed.substring(idx + MEDIA_URL_PREFIX.length());
        int queryIdx = rest.indexOf('?');
        if (queryIdx >= 0) {
            rest = rest.substring(0, queryIdx);
        }
        int slashIdx = rest.indexOf('/');
        if (slashIdx >= 0) {
            rest = rest.substring(0, slashIdx);
        }
        try {
            return UUID.fromString(rest);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private String executeUploadAvatar(
            String ownerKeycloakId,
            byte[] content,
            String filename,
            String contentType,
            boolean allowAuthRetry
    ) {
        ByteArrayResource resource = new ByteArrayResource(content) {
            @Override
            public String getFilename() {
                return filename;
            }
        };

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", resource);
        body.add("ownerKeycloakId", ownerKeycloakId);
        body.add("category", "AVATAR");
        body.add("attached", "true");

        RestClient.RequestBodySpec spec = restClient.post()
                .uri("/internal/v1/media/upload")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body);

        if (authEnabled) {
            spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenProvider.getAccessToken());
        }

        try {
            MediaUploadResponse response = spec.retrieve().body(MediaUploadResponse.class);
            if (response == null || response.url() == null || response.url().isBlank()) {
                throw new IllegalStateException("media-service не вернул URL загруженного аватара");
            }
            return response.url();
        } catch (RestClientResponseException ex) {
            if (authEnabled && allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("media-service вернул 401; обновляем M2M токен и повторяем загрузку аватара");
                tokenProvider.invalidate();
                return executeUploadAvatar(ownerKeycloakId, content, filename, contentType, false);
            }
            if (ex.getStatusCode().is4xxClientError()) {
                throw new BusinessValidationException("Поддерживаются только изображения JPG, PNG или WEBP");
            }
            throw ex;
        }
    }

    private void executeAttach(UUID id, boolean allowAuthRetry) {
        RestClient.RequestHeadersSpec<?> spec = restClient.post()
                .uri("/internal/v1/media/{id}/attach", id);
        if (authEnabled) {
            spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenProvider.getAccessToken());
        }
        try {
            spec.retrieve().toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                return;
            }
            if (authEnabled && allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                tokenProvider.invalidate();
                executeAttach(id, false);
                return;
            }
            throw ex;
        }
    }

    private void executeDelete(UUID id, boolean allowAuthRetry) {
        RestClient.RequestHeadersSpec<?> spec = restClient.delete()
                .uri("/internal/v1/media/{id}", id);
        if (authEnabled) {
            spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenProvider.getAccessToken());
        }
        try {
            spec.retrieve().toBodilessEntity();
        } catch (RestClientResponseException ex) {
            if (ex.getStatusCode().value() == HttpStatus.NOT_FOUND.value()) {
                return;
            }
            if (authEnabled && allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                tokenProvider.invalidate();
                executeDelete(id, false);
                return;
            }
            throw ex;
        }
    }

    public record MediaUploadResponse(UUID id, String url, String contentType, long sizeBytes) {
    }
}

