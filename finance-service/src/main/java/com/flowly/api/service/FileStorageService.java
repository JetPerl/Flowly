package com.flowly.api.service;

import org.springframework.web.multipart.MultipartFile;

import java.util.Collection;

public interface FileStorageService {

    String storeAvatar(String ownerKeycloakId, MultipartFile file);

    void attachMediaSafely(String mediaUrl);

    void deleteFilesSafely(Collection<String> photoUrls);

    void deleteAvatarSafely(String avatarUrl);
}
