package com.flowly.currency.model.response;

public record HttpErrorResponse(
        int status,
        String type,
        String message
) {
}

