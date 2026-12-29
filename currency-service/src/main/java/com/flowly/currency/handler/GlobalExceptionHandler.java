package com.flowly.currency.handler;

import com.flowly.currency.exception.BusinessValidationException;
import com.flowly.currency.exception.ResourceNotFoundException;
import com.flowly.currency.model.response.HttpErrorResponse;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.stream.Collectors;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<HttpErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(err -> "Поле '" + err.getField() + "' " + err.getDefaultMessage())
                .collect(Collectors.joining("; "));
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", message);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<HttpErrorResponse> handleConstraintViolation(ConstraintViolationException ex) {
        String message = ex.getConstraintViolations().stream()
                .map(violation -> violation.getMessage())
                .findFirst()
                .orElse("Некорректные данные в запросе");
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<HttpErrorResponse> handleHttpMessageNotReadable() {
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", "Некорректный формат JSON или недопустимое значение полей");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<HttpErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", "Некорректное значение параметра '" + ex.getName() + "'");
    }

    @ExceptionHandler(BusinessValidationException.class)
    public ResponseEntity<HttpErrorResponse> handleBusiness(BusinessValidationException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Bad Request", ex.getMessage());
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNotFound(ResourceNotFoundException ex) {
        return buildError(HttpStatus.NOT_FOUND, "Not Found", ex.getMessage());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNoResourceFound() {
        return buildError(HttpStatus.NOT_FOUND, "Not Found", "Запрашиваемый ресурс не найден");
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<HttpErrorResponse> handleUnauthorized() {
        return buildError(HttpStatus.UNAUTHORIZED, "Unauthorized", "Отсутствует или некорректный токен авторизации");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<HttpErrorResponse> handleAccessDenied() {
        return buildError(HttpStatus.FORBIDDEN, "Forbidden", "У вас нет прав для выполнения данного действия");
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

