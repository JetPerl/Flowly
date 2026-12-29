package com.flowly.media.service;

import com.flowly.media.model.dto.MediaDownload;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.response.MediaUploadResponse;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

public interface MediaService {

    MediaUploadResponse upload(String ownerKeycloakId, MultipartFile file, MediaCategory category, boolean attached);

    MediaDownload downloadForOwner(UUID id, String requesterKeycloakId);

    void deleteForOwner(UUID id, String requesterKeycloakId);

    void attachInternal(UUID id);

    void deleteInternal(UUID id);

    void deleteAllForUserInternal(String keycloakId);

    int cleanupExpiredPending();
}

