package com.flowly.media.handler;

import com.flowly.media.exception.BusinessValidationException;
import com.flowly.media.exception.ForbiddenAccessException;
import com.flowly.media.exception.ResourceNotFoundException;
import com.flowly.media.exception.StorageException;
import com.flowly.media.model.response.HttpErrorResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    @ExceptionHandler(BusinessValidationException.class)
    public ResponseEntity<HttpErrorResponse> handleBusiness(BusinessValidationException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", ex.getMessage());
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<HttpErrorResponse> handleMaxUploadSize() {
        return buildError(HttpStatus.PAYLOAD_TOO_LARGE, "Payload Too Large", "Размер загружаемого файла превышает допустимый лимит");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<HttpErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", "Некорректное значение параметра '" + ex.getName() + "'");
    }

    @ExceptionHandler(ForbiddenAccessException.class)
    public ResponseEntity<HttpErrorResponse> handleForbidden(ForbiddenAccessException ex) {
        return buildError(HttpStatus.FORBIDDEN, "Forbidden", ex.getMessage());
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<HttpErrorResponse> handleAccessDenied() {
        return buildError(HttpStatus.FORBIDDEN, "Forbidden", "У вас нет прав для выполнения данного действия");
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<HttpErrorResponse> handleUnauthorized() {
        return buildError(HttpStatus.UNAUTHORIZED, "Unauthorized", "Отсутствует или некорректный токен авторизации");
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNotFound(ResourceNotFoundException ex) {
        return buildError(HttpStatus.NOT_FOUND, "Not Found", ex.getMessage());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNoResourceFound() {
        return buildError(HttpStatus.NOT_FOUND, "Not Found", "Запрашиваемый ресурс не найден");
    }

    @ExceptionHandler(StorageException.class)
    public ResponseEntity<HttpErrorResponse> handleStorage(StorageException ex) {
        log.error("Ошибка объектного хранилища: {}", ex.getMessage(), ex);
        return buildError(HttpStatus.BAD_GATEWAY, "Bad Gateway", "Хранилище файлов временно недоступно");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<HttpErrorResponse> handleInternal(Exception ex) {
        log.error("Неизвестная ошибка сервера", ex);
        return buildError(HttpStatus.INTERNAL_SERVER_ERROR, "Internal Server Error", "Неизвестная ошибка сервера. Попробуйте снова");
    }

    private ResponseEntity<HttpErrorResponse> buildError(HttpStatus status, String type, String message) {
        return ResponseEntity.status(status).body(new HttpErrorResponse(status.value(), type, message));
    }
}

