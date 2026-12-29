package com.flowly.media.controller;

import com.flowly.media.config.openapi.paths.ApiPaths;
import com.flowly.media.model.enums.MediaCategory;
import com.flowly.media.model.response.MediaUploadResponse;
import com.flowly.media.service.MediaService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping(ApiPaths.INTERNAL_API_V1)
public class InternalMediaController {

    private final MediaService mediaService;

    @PostMapping(value = "/media/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MediaUploadResponse> uploadInternal(
            @RequestParam("file") MultipartFile file,
            @RequestParam("ownerKeycloakId") String ownerKeycloakId,
            @RequestParam(value = "category", defaultValue = "AVATAR") MediaCategory category,
            @RequestParam(value = "attached", defaultValue = "true") boolean attached
    ) {
        return ResponseEntity.ok(mediaService.upload(ownerKeycloakId, file, category, attached));
    }

    @PostMapping("/media/{id}/attach")
    public ResponseEntity<Void> attachInternal(@PathVariable UUID id) {
        mediaService.attachInternal(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/media/{id}")
    public ResponseEntity<Void> deleteInternal(@PathVariable UUID id) {
        mediaService.deleteInternal(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/users/{keycloakId}")
    public ResponseEntity<Void> deleteAllForUser(@PathVariable String keycloakId) {
        mediaService.deleteAllForUserInternal(keycloakId);
        return ResponseEntity.noContent().build();
    }
}

