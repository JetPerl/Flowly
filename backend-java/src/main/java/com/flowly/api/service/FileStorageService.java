package com.flowly.api.service;

import org.springframework.web.multipart.MultipartFile;

import java.util.Collection;

public interface FileStorageService {

    String storeFile(MultipartFile file);

    String storeAvatar(MultipartFile file);

    void deleteFilesSafely(Collection<String> photoUrls);

    void deleteAvatarSafely(String avatarUrl);
}
