package com.flowly.media.model.dto;

public record MediaDownload(
        byte[] bytes,
        String contentType,
        String sha256,
        long sizeBytes
) {
}

