package com.flowly.auth.handler;

import com.flowly.auth.exception.AccountDisabledException;
import com.flowly.auth.exception.BusinessValidationException;
import com.flowly.auth.exception.ConflictException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.InvalidCredentialsException;
import com.flowly.auth.exception.InvalidRequestException;
import com.flowly.auth.exception.ResourceNotFoundException;
import com.flowly.auth.model.response.HttpErrorResponse;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.ElementKind;
import jakarta.validation.Path;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.stream.Collectors;

@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<HttpErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getAllErrors().stream()
                .map(err -> {
                    String defaultMsg = err.getDefaultMessage() != null ? err.getDefaultMessage() : "некорректное значение";
                    if (err instanceof FieldError fieldError) {
                        return "Поле '" + fieldError.getField() + "': " + defaultMsg;
                    }
                    return defaultMsg;
                })
                .sorted()
                .collect(Collectors.joining("; "));

        if (message.isBlank()) {
            message = "Некорректные данные в запросе";
        }
        log.warn("Ошибка валидации тела запроса: {}", message);
        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<HttpErrorResponse> handleConstraintViolation(ConstraintViolationException ex) {
        String message = ex.getConstraintViolations().stream()
                .map(this::formatConstraintViolation)
                .sorted()
                .collect(Collectors.joining("; "));
        if (message.isBlank()) {
            message = "Некорректные параметры запроса";
        }
        log.warn("Ошибка валидации ограничений: {}", message);
        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<HttpErrorResponse> handleMethodValidation(HandlerMethodValidationException ex) {
        String message = ex.getParameterValidationResults().stream()
                .flatMap(result -> {
                    String paramName = result.getMethodParameter().getParameterName();
                    return result.getResolvableErrors().stream()
                            .map(err -> {
                                String defaultMsg = err.getDefaultMessage() != null
                                        ? err.getDefaultMessage()
                                        : "некорректное значение";
                                if (err instanceof FieldError fieldError) {
                                    return "Поле '" + fieldError.getField() + "': " + defaultMsg;
                                }
                                if (paramName != null && !paramName.isBlank()) {
                                    return "Параметр '" + paramName + "': " + defaultMsg;
                                }
                                return defaultMsg;
                            });
                })
                .sorted()
                .collect(Collectors.joining("; "));

        if (message.isBlank()) {
            message = "Некорректные параметры запроса";
        }
        log.warn("Ошибка валидации параметров метода: {}", message);
        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<HttpErrorResponse> handleUnreadableBody(HttpMessageNotReadableException ex) {
        log.warn("Некорректный формат тела запроса: {}", ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Некорректный формат JSON или недопустимое значение полей");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<HttpErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        log.warn("Некорректный тип параметра '{}': {}", ex.getName(), ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Некорректное значение параметра '" + ex.getName() + "'");
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<HttpErrorResponse> handleMissingParam(MissingServletRequestParameterException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Отсутствует обязательный параметр запроса: '" + ex.getParameterName() + "'");
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<HttpErrorResponse> handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        String contentType = ex.getContentType() != null ? ex.getContentType().toString() : "отсутствует";
        return buildError(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Неподдерживаемый Content-Type: " + contentType);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<HttpErrorResponse> handleMethodNotAllowed(HttpRequestMethodNotSupportedException ex) {
        return buildError(HttpStatus.METHOD_NOT_ALLOWED, "HTTP-метод '" + ex.getMethod() + "' не поддерживается для данного эндпоинта");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNoResourceFound() {
        return buildError(HttpStatus.NOT_FOUND, "Запрашиваемый ресурс не найден");
    }

    @ExceptionHandler(InvalidRequestException.class)
    public ResponseEntity<HttpErrorResponse> handleInvalidRequest(InvalidRequestException ex) {
        return buildError(HttpStatus.BAD_REQUEST, messageOrDefault(ex.getMessage(), "Некорректные данные в запросе"));
    }

    @ExceptionHandler(InvalidCredentialsException.class)
    public ResponseEntity<HttpErrorResponse> handleInvalidCredentials(InvalidCredentialsException ex) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(HttpErrorResponse.of(HttpStatus.UNAUTHORIZED, messageOrDefault(ex.getMessage(), "Неверные учётные данные")));
    }

    @ExceptionHandler(AccountDisabledException.class)
    public ResponseEntity<HttpErrorResponse> handleAccountDisabled(AccountDisabledException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(HttpErrorResponse.of(HttpStatus.FORBIDDEN, messageOrDefault(ex.getMessage(), "Учётная запись заблокирована")));
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNotFound(ResourceNotFoundException ex) {
        return buildError(HttpStatus.NOT_FOUND, messageOrDefault(ex.getMessage(), "Запрашиваемый ресурс не найден"));
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<HttpErrorResponse> handleConflict(ConflictException ex) {
        return buildError(HttpStatus.CONFLICT, messageOrDefault(ex.getMessage(), "Конфликт данных"));
    }

    @ExceptionHandler(BusinessValidationException.class)
    public ResponseEntity<HttpErrorResponse> handleBusiness(BusinessValidationException ex) {
        return buildError(HttpStatus.UNPROCESSABLE_CONTENT, messageOrDefault(ex.getMessage(), "Нарушение бизнес-логики запроса"));
    }

    @ExceptionHandler(DownstreamServiceException.class)
    public ResponseEntity<HttpErrorResponse> handleDownstream(DownstreamServiceException ex) {
        return buildError(ex.getStatus(), messageOrDefault(ex.getMessage(), "Сервис временно недоступен. Попробуйте чуть позже"));
    }

    @ExceptionHandler({AuthenticationException.class, AccessDeniedException.class})
    public void rethrowSecurityExceptions(RuntimeException ex) {
        throw ex;
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<HttpErrorResponse> handleInternal(Exception ex) {
        log.error("Неизвестная ошибка сервера", ex);
        return buildError(HttpStatus.INTERNAL_SERVER_ERROR, "Неизвестная ошибка сервера. Попробуйте снова");
    }

    private ResponseEntity<HttpErrorResponse> buildError(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(HttpErrorResponse.of(status, message));
    }

    private String formatConstraintViolation(ConstraintViolation<?> violation) {
        String defaultMsg = violation.getMessage() != null ? violation.getMessage() : "некорректное значение";
        String field = extractFieldPath(violation.getPropertyPath());
        if (!field.isBlank()) {
            return "Параметр '" + field + "': " + defaultMsg;
        }
        return defaultMsg;
    }

    private String extractFieldPath(Path propertyPath) {
        if (propertyPath == null) {
            return "";
        }
        String raw = propertyPath.toString();
        if (raw.isBlank()) {
            return "";
        }
        var iterator = propertyPath.iterator();
        if (iterator.hasNext()) {
            ElementKind firstKind = iterator.next().getKind();
            if (firstKind == ElementKind.METHOD || firstKind == ElementKind.CONSTRUCTOR) {
                int firstDot = raw.indexOf('.');
                return (firstDot >= 0 && firstDot < raw.length() - 1) ? raw.substring(firstDot + 1) : "";
            }
        }
        return raw;
    }

    private String messageOrDefault(String message, String fallback) {
        return (message == null || message.isBlank()) ? fallback : message;
    }
}

