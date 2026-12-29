package com.flowly.media.controller;

import com.flowly.media.config.openapi.paths.ApiPaths;
import com.flowly.media.model.dto.MediaDownload;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.response.MediaUploadResponse;
import com.flowly.media.service.MediaService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.UUID;

@RestController
@RequestMapping(ApiPaths.MEDIA)
@RequiredArgsConstructor
@Tag(name = "Медиафайлы", description = "Приватная загрузка и получение изображений пользователя")
public class MediaController {

    private final MediaService mediaService;

    @Operation(summary = "Загрузить медиафайл пользователя")
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MediaUploadResponse> upload(
            Authentication authentication,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "category", defaultValue = "RECEIPT") MediaCategory category
    ) {
        return ResponseEntity.ok(mediaService.upload(authentication.getName(), file, category, false));
    }

    @Operation(summary = "Получить приватный медиафайл владельца")
    @GetMapping("/{id}")
    public ResponseEntity<byte[]> download(
            Authentication authentication,
            @PathVariable UUID id
    ) {
        MediaDownload media = mediaService.downloadForOwner(id, authentication.getName());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(media.contentType()))
                .contentLength(media.sizeBytes())
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .eTag("\"" + media.sha256() + "\"")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
                .body(media.bytes());
    }

    @Operation(summary = "Удалить медиафайл владельца")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(
            Authentication authentication,
            @PathVariable UUID id
    ) {
        mediaService.deleteForOwner(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}

