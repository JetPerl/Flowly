package com.flowly.api.service.impl;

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
import java.util.Objects;
import java.util.UUID;

@Service
@Slf4j
public class FileStorageServiceImpl implements FileStorageService {

    private static final String OPERATIONS_PUBLIC_PREFIX = "/uploads/operations/";

    private final Path fileStorageLocation = Paths.get("uploads/operations").toAbsolutePath().normalize();

    public FileStorageServiceImpl() {
        try {
            Files.createDirectories(this.fileStorageLocation);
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
    public void deleteFilesSafely(Collection<String> photoUrls) {
        if (photoUrls == null || photoUrls.isEmpty()) {
            return;
        }
        for (String url : photoUrls) {
            if (url == null || !url.startsWith(OPERATIONS_PUBLIC_PREFIX)) {
                continue;
            }
            String fileName = url.substring(OPERATIONS_PUBLIC_PREFIX.length());
            if (fileName.isBlank() || fileName.contains("/") || fileName.contains("\\")) {
                continue;
            }
            Path target = this.fileStorageLocation.resolve(fileName).normalize();
            if (!target.startsWith(this.fileStorageLocation)) {
                log.warn("Пропущена попытка удаления файла вне директории загрузок: {}", url);
                continue;
            }
            try {
                Files.deleteIfExists(target);
            } catch (IOException ex) {
                log.warn("Не удалось удалить файл чека {}: {}", fileName, ex.getMessage());
            }
        }
    }
}
