package com.flowly.media.model.response;

import java.util.UUID;

public record MediaUploadResponse(
        UUID id,
        String url,
        String contentType,
        long sizeBytes
) {
}

