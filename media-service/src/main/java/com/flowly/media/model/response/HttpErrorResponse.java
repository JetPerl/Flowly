package com.flowly.media.model.response;

public record HttpErrorResponse(
        int status,
        String type,
        String message
) {
}

