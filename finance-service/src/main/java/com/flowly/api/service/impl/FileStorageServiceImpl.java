package com.flowly.api.service.impl;

import com.flowly.api.client.MediaServiceClient;
import com.flowly.api.service.FileStorageService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.util.Collection;

/**
 * Адаптер хранения медиафайлов поверх выделенного {@code media-service} (MinIO/S3).
 */
@Service
@RequiredArgsConstructor
public class FileStorageServiceImpl implements FileStorageService {

    private final MediaServiceClient mediaServiceClient;

    @Override
    public String storeAvatar(String ownerKeycloakId, MultipartFile file) {
        return mediaServiceClient.uploadAvatar(ownerKeycloakId, file);
    }

    @Override
    public void attachMediaSafely(String mediaUrl) {
        mediaServiceClient.attachMedia(mediaUrl);
    }

    @Override
    public void deleteFilesSafely(Collection<String> photoUrls) {
        if (photoUrls == null || photoUrls.isEmpty()) {
            return;
        }
        for (String url : photoUrls) {
            mediaServiceClient.deleteMediaSafely(url);
        }
    }

    @Override
    public void deleteAvatarSafely(String avatarUrl) {
        mediaServiceClient.deleteMediaSafely(avatarUrl);
    }
}
