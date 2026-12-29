package com.flowly.auth.model.response;

import org.springframework.http.HttpStatus;

/**
 * Единый формат ответа при возникновении ошибок API (согласован с finance-service и analytics-service).
 */
public record HttpErrorResponse(
        int status,
        String type,
        String message
) {
    public static final String UNAUTHORIZED_MESSAGE = "Отсутствует или некорректный токен авторизации";
    public static final String FORBIDDEN_MESSAGE = "У вас нет прав для выполнения данного действия";

    public static HttpErrorResponse of(HttpStatus status, String message) {
        return new HttpErrorResponse(status.value(), status.getReasonPhrase(), message);
    }

    public static HttpErrorResponse unauthorized() {
        return of(HttpStatus.UNAUTHORIZED, UNAUTHORIZED_MESSAGE);
    }

    public static HttpErrorResponse forbidden() {
        return of(HttpStatus.FORBIDDEN, FORBIDDEN_MESSAGE);
    }
}

