package com.flowly.media.controller;

import com.flowly.media.config.openapi.paths.ApiPaths;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.response.MediaUploadResponse;
import com.flowly.media.service.MediaService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Обратно-совместимый эндпоинт для мобильного клиента ({@code POST /api/v1/files/upload}).
 */
@RestController
@RequestMapping(ApiPaths.FILES)
@RequiredArgsConstructor
@Tag(name = "Файлы", description = "Совместимый маршрут загрузки фото чеков")
public class LegacyFileUploadController {

    private final MediaService mediaService;

    @Operation(summary = "Загрузка фото чека операции")
    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MediaUploadResponse> uploadFile(
            Authentication authentication,
            @RequestParam("file") MultipartFile file
    ) {
        return ResponseEntity.ok(mediaService.upload(authentication.getName(), file, MediaCategory.RECEIPT, false));
    }
}

