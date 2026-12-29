package com.flowly.media.service.impl;

import com.flowly.media.config.MediaProperties;
import com.flowly.media.config.openapi.paths.ApiPaths;
import com.flowly.media.exception.BusinessValidationException;
import com.flowly.media.exception.ForbiddenAccessException;
import com.flowly.media.exception.ResourceNotFoundException;
import com.flowly.media.model.dto.MediaDownload;
import com.flowly.media.model.entity.MediaFile;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.enums.MediaStatus;
import com.flowly.media.model.response.MediaUploadResponse;
import com.flowly.media.repository.MediaFileRepository;
import com.flowly.media.service.ImageSanitizerService;
import com.flowly.media.service.MediaService;
import com.flowly.media.storage.ObjectStorageClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class MediaServiceImpl implements MediaService {

    private final MediaFileRepository mediaFileRepository;
    private final ObjectStorageClient objectStorageClient;
    private final ImageSanitizerService imageSanitizerService;
    private final MediaProperties props;

    @Override
    @Transactional
    public MediaUploadResponse upload(
            String ownerKeycloakId,
            MultipartFile file,
            MediaCategory category,
            boolean attached
    ) {
        if (ownerKeycloakId == null || ownerKeycloakId.isBlank()) {
            throw new BusinessValidationException("Не указан владелец файла");
        }
        MediaCategory resolvedCategory = category != null ? category : MediaCategory.RECEIPT;
        ImageSanitizerService.SanitizedImage sanitized = imageSanitizerService.sanitize(file, resolvedCategory);

        UUID id = UUID.randomUUID();
        String objectKey = resolvedCategory.name().toLowerCase(Locale.ROOT)
                + "/" + ownerKeycloakId.trim()
                + "/" + id + "." + sanitized.extension();

        objectStorageClient.putObject(objectKey, sanitized.bytes(), sanitized.contentType());

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        MediaFile entity = MediaFile.builder()
                .id(id)
                .ownerKeycloakId(ownerKeycloakId.trim())
                .category(resolvedCategory)
                .objectKey(objectKey)
                .contentType(sanitized.contentType())
                .sizeBytes(sanitized.bytes().length)
                .sha256(sanitized.sha256())
                .status(attached ? MediaStatus.ATTACHED : MediaStatus.PENDING)
                .createdAt(now)
                .updatedAt(now)
                .build();

        try {
            mediaFileRepository.saveAndFlush(entity);
        } catch (RuntimeException ex) {
            deleteFromStorageBestEffort(objectKey);
            throw ex;
        }

        return new MediaUploadResponse(
                id,
                ApiPaths.MEDIA + "/" + id,
                sanitized.contentType(),
                sanitized.bytes().length
        );
    }

    @Override
    @Transactional(readOnly = true)
    public MediaDownload downloadForOwner(UUID id, String requesterKeycloakId) {
        MediaFile file = mediaFileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Файл не найден"));
        if (!file.getOwnerKeycloakId().equals(requesterKeycloakId)) {
            throw new ForbiddenAccessException("Нет доступа к запрашиваемому файлу");
        }
        byte[] bytes = objectStorageClient.getObject(file.getObjectKey())
                .orElseThrow(() -> new ResourceNotFoundException("Файл не найден в хранилище"));
        return new MediaDownload(bytes, file.getContentType(), file.getSha256(), bytes.length);
    }

    @Override
    @Transactional
    public void deleteForOwner(UUID id, String requesterKeycloakId) {
        MediaFile file = mediaFileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Файл не найден"));
        if (!file.getOwnerKeycloakId().equals(requesterKeycloakId)) {
            throw new ForbiddenAccessException("Нет доступа к удаляемому файлу");
        }
        mediaFileRepository.delete(file);
        deleteFromStorageBestEffort(file.getObjectKey());
    }

    @Override
    @Transactional
    public void attachInternal(UUID id) {
        mediaFileRepository.findById(id).ifPresent(file -> {
            if (file.getStatus() != MediaStatus.ATTACHED) {
                file.setStatus(MediaStatus.ATTACHED);
                file.setUpdatedAt(OffsetDateTime.now(ZoneOffset.UTC));
                mediaFileRepository.save(file);
            }
        });
    }

    @Override
    @Transactional
    public void deleteInternal(UUID id) {
        mediaFileRepository.findById(id).ifPresent(file -> {
            mediaFileRepository.delete(file);
            deleteFromStorageBestEffort(file.getObjectKey());
        });
    }

    @Override
    @Transactional
    public void deleteAllForUserInternal(String keycloakId) {
        List<MediaFile> files = mediaFileRepository.findAllByOwnerKeycloakId(keycloakId);
        if (files.isEmpty()) {
            return;
        }
        for (MediaFile file : files) {
            deleteFromStorageBestEffort(file.getObjectKey());
        }
        mediaFileRepository.deleteAll(files);
        log.info("Удалено {} медиафайлов пользователя keycloakId={}", files.size(), keycloakId);
    }

    @Override
    @Scheduled(
            fixedRateString = "${app.media.cleanup-interval-ms:3600000}",
            initialDelayString = "${app.media.cleanup-interval-ms:3600000}"
    )
    @Transactional
    public int cleanupExpiredPending() {
        OffsetDateTime cutoff = OffsetDateTime.now(ZoneOffset.UTC).minusHours(props.pendingTtlHours());
        List<MediaFile> expired = mediaFileRepository.findAllByStatusAndCreatedAtBefore(MediaStatus.PENDING, cutoff);
        if (expired.isEmpty()) {
            return 0;
        }
        for (MediaFile file : expired) {
            deleteFromStorageBestEffort(file.getObjectKey());
        }
        mediaFileRepository.deleteAll(expired);
        log.info("Очищено {} неиспользуемых PENDING-файлов старше {} ч.", expired.size(), props.pendingTtlHours());
        return expired.size();
    }

    private void deleteFromStorageBestEffort(String objectKey) {
        try {
            objectStorageClient.deleteObject(objectKey);
        } catch (Exception ex) {
            log.warn("Не удалось удалить объект '{}' из S3: {}", objectKey, ex.getMessage());
        }
    }
}

