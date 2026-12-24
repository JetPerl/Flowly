package com.flowly.api.service.impl;

import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.service.FileStorageService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Collection;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
@Slf4j
public class FileStorageServiceImpl implements FileStorageService {

    private static final String OPERATIONS_PUBLIC_PREFIX = "/uploads/operations/";
    private static final String AVATARS_PUBLIC_PREFIX = "/uploads/avatars/";
    private static final long MAX_AVATAR_SIZE_BYTES = 5L * 1024L * 1024L;
    private static final Set<String> ALLOWED_AVATAR_EXTENSIONS = Set.of(".jpg", ".jpeg", ".png", ".webp");
    private static final Map<String, String> CONTENT_TYPE_TO_EXT = Map.of(
            "image/jpeg", ".jpg",
            "image/jpg", ".jpg",
            "image/png", ".png",
            "image/webp", ".webp"
    );

    private final Path fileStorageLocation = Paths.get("uploads/operations").toAbsolutePath().normalize();
    private final Path avatarStorageLocation = Paths.get("uploads/avatars").toAbsolutePath().normalize();

    public FileStorageServiceImpl() {
        try {
            Files.createDirectories(this.fileStorageLocation);
            Files.createDirectories(this.avatarStorageLocation);
        } catch (Exception ex) {
            throw new RuntimeException("Не удалось создать директорию для загрузки файлов!", ex);
        }
    }

    @Override
    public String storeFile(MultipartFile file) {
        String originalFileName = StringUtils.cleanPath(Objects.requireNonNull(file.getOriginalFilename()));
        String fileExtension = originalFileName.substring(originalFileName.lastIndexOf("."));
        String fileName = UUID.randomUUID().toString() + fileExtension;

        try {
            Path targetLocation = this.fileStorageLocation.resolve(fileName).normalize();
            if (!targetLocation.startsWith(this.fileStorageLocation)) {
                throw new IllegalArgumentException("Недопустимое имя файла");
            }
            Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);

            return OPERATIONS_PUBLIC_PREFIX + fileName;
        } catch (IOException ex) {
            throw new RuntimeException("Не удалось сохранить файл " + fileName, ex);
        }
    }

    @Override
    public String storeAvatar(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessValidationException("Файл аватара не может быть пустым");
        }
        if (file.getSize() > MAX_AVATAR_SIZE_BYTES) {
            throw new BusinessValidationException("Размер аватара не должен превышать 5 МБ");
        }

        String fileExtension = resolveAvatarExtension(file);
        String fileName = UUID.randomUUID().toString() + fileExtension;

        try {
            Path targetLocation = this.avatarStorageLocation.resolve(fileName).normalize();
            if (!targetLocation.startsWith(this.avatarStorageLocation)) {
                throw new IllegalArgumentException("Недопустимое имя файла");
            }
            Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);
            return AVATARS_PUBLIC_PREFIX + fileName;
        } catch (IOException ex) {
            throw new RuntimeException("Не удалось сохранить аватар " + fileName, ex);
        }
    }

    @Override
    public void deleteFilesSafely(Collection<String> photoUrls) {
        if (photoUrls == null || photoUrls.isEmpty()) {
            return;
        }
        for (String url : photoUrls) {
            deleteFileByPrefix(url, OPERATIONS_PUBLIC_PREFIX, this.fileStorageLocation, "файла чека");
        }
    }

    @Override
    public void deleteAvatarSafely(String avatarUrl) {
        deleteFileByPrefix(avatarUrl, AVATARS_PUBLIC_PREFIX, this.avatarStorageLocation, "аватара");
    }

    private void deleteFileByPrefix(String url, String publicPrefix, Path storageDir, String label) {
        if (url == null || !url.startsWith(publicPrefix)) {
            return;
        }
        String fileName = url.substring(publicPrefix.length());
        if (fileName.isBlank() || fileName.contains("/") || fileName.contains("\\")) {
            return;
        }
        Path target = storageDir.resolve(fileName).normalize();
        if (!target.startsWith(storageDir)) {
            log.warn("Пропущена попытка удаления {} вне директории загрузок: {}", label, url);
            return;
        }
        try {
            Files.deleteIfExists(target);
        } catch (IOException ex) {
            log.warn("Не удалось удалить файл {} {}: {}", label, fileName, ex.getMessage());
        }
    }

    private String resolveAvatarExtension(MultipartFile file) {
        String contentType = file.getContentType();
        if (contentType != null) {
            String normalizedType = contentType.trim().toLowerCase(Locale.ROOT);
            String mapped = CONTENT_TYPE_TO_EXT.get(normalizedType);
            if (mapped != null) {
                return mapped;
            }
        }
        String original = file.getOriginalFilename();
        if (original != null) {
            String clean = StringUtils.cleanPath(original);
            int dot = clean.lastIndexOf('.');
            if (dot >= 0 && dot < clean.length() - 1) {
                String ext = clean.substring(dot).toLowerCase(Locale.ROOT);
                if (ALLOWED_AVATAR_EXTENSIONS.contains(ext)) {
                    return ext;
                }
            }
        }
        throw new BusinessValidationException("Поддерживаются только изображения JPG, PNG или WEBP");
    }
}
