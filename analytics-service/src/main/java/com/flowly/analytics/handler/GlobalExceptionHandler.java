package com.flowly.analytics.handler;

import com.flowly.analytics.exception.BusinessValidationException;
import com.flowly.analytics.exception.InvalidPeriodException;
import com.flowly.analytics.exception.MissingExchangeRateException;
import com.flowly.analytics.model.response.HttpErrorResponse;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.ElementKind;
import jakarta.validation.Path;
import lombok.extern.slf4j.Slf4j;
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

import java.time.DateTimeException;
import java.time.format.DateTimeParseException;
import java.time.zone.ZoneRulesException;
import java.util.stream.Collectors;

/**
 * Глобальный перехватчик исключений REST-контроллеров Flowly Analytics.
 * Приводит все ошибки валидации, аутентификации и бизнес-логики к стандартизированному ответу HttpErrorResponse.
 */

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
        log.warn("Ошибка валидации ограничений (ConstraintViolation): {}", message);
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

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<HttpErrorResponse> handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        String contentType = ex.getContentType() != null ? ex.getContentType().toString() : "отсутствует";
        return buildError(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "Неподдерживаемый Content-Type: " + contentType);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<HttpErrorResponse> handleNoResourceFound() {
        return buildError(HttpStatus.NOT_FOUND, "Запрашиваемый ресурс не найден");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<HttpErrorResponse> handleHttpRequestMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        return buildError(HttpStatus.METHOD_NOT_ALLOWED, "HTTP-метод '" + ex.getMethod() + "' не поддерживается для данного эндпоинта");
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<HttpErrorResponse> handleMissingServletRequestParameter(MissingServletRequestParameterException ex) {
        return buildError(HttpStatus.BAD_REQUEST, "Отсутствует обязательный параметр запроса: '" + ex.getParameterName() + "'");
    }

    @ExceptionHandler(InvalidPeriodException.class)
    public ResponseEntity<HttpErrorResponse> handleInvalid(InvalidPeriodException ex) {
        String message = messageOrDefault(ex.getMessage(), "Некорректный период запроса");
        log.warn("Некорректный период запроса: {}", message);
        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(MissingExchangeRateException.class)
    public ResponseEntity<HttpErrorResponse> handleMissing(MissingExchangeRateException ex) {
        String message = messageOrDefault(ex.getMessage(), "Отсутствует курс валюты для конвертации");
        log.warn("Ошибка конвертации валюты: {}", message);
        return buildError(HttpStatus.UNPROCESSABLE_CONTENT, message);
    }

    @ExceptionHandler(BusinessValidationException.class)
    public ResponseEntity<HttpErrorResponse> handleBusiness(BusinessValidationException ex) {
        String message = messageOrDefault(ex.getMessage(), "Нарушение бизнес-логики запроса");
        log.warn("Нарушение бизнес-логики: {}", message);
        return buildError(HttpStatus.UNPROCESSABLE_CONTENT, message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<HttpErrorResponse> handleUnreadableBody(HttpMessageNotReadableException ex) {
        log.warn("Некорректный формат тела запроса: {}", ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Некорректный формат данных в запросе");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<HttpErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        log.warn("Некорректный тип параметра '{}': {}", ex.getName(), ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Некорректное значение параметра '" + ex.getName() + "'");
    }

    @ExceptionHandler({DateTimeParseException.class, ZoneRulesException.class})
    public ResponseEntity<HttpErrorResponse> handleDateTime(DateTimeException ex) {
        log.warn("Некорректная дата или часовой пояс: {}", ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Некорректная дата или часовой пояс");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<HttpErrorResponse> handleInternal(Exception ex) {
        log.error("Неизвестная ошибка сервера", ex);
        return buildError(HttpStatus.INTERNAL_SERVER_ERROR, "Неизвестная ошибка сервера. Попробуйте снова");
    }

    @ExceptionHandler({AuthenticationException.class, AccessDeniedException.class})
    public void rethrowSecurityExceptions(RuntimeException ex) {
        throw ex;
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
