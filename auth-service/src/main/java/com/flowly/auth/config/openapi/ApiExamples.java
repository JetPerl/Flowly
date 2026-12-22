package com.flowly.auth.config.openapi;

import com.flowly.auth.model.response.HttpErrorResponse;

public final class ApiExamples {

    public static final String STANDARD_BAD_REQUEST = """
            {
              "status": 400,
              "type": "Bad Request",
              "message": "Некорректные данные в запросе"
            }
            """;

    public static final String STANDARD_UNAUTHORIZED = """
            {
              "status": 401,
              "type": "Unauthorized",
              "message": "%s"
            }
            """.formatted(HttpErrorResponse.UNAUTHORIZED_MESSAGE);

    public static final String INVALID_CREDENTIALS = """
            {
              "status": 401,
              "type": "Unauthorized",
              "message": "Неверный адрес электронной почты или пароль"
            }
            """;

    public static final String STANDARD_FORBIDDEN = """
            {
              "status": 403,
              "type": "Forbidden",
              "message": "%s"
            }
            """.formatted(HttpErrorResponse.FORBIDDEN_MESSAGE);

    public static final String RESOURCE_NOT_FOUND = """
            {
              "status": 404,
              "type": "Not Found",
              "message": "Запрашиваемый ресурс не найден"
            }
            """;

    public static final String CONFLICT_RESPONSE = """
            {
              "status": 409,
              "type": "Conflict",
              "message": "Пользователь с адресом user@example.com уже зарегистрирован"
            }
            """;

    public static final String BUSINESS_VALIDATION_ERROR = """
            {
              "status": 422,
              "type": "Unprocessable Content",
              "message": "Администратор не может удалить собственный аккаунт"
            }
            """;

    public static final String SERVICE_UNAVAILABLE_ERROR = """
            {
              "status": 503,
              "type": "Service Unavailable",
              "message": "Сервис аутентификации временно недоступен. Попробуйте чуть позже"
            }
            """;

    public static final String STANDARD_INTERNAL_ERROR = """
            {
              "status": 500,
              "type": "Internal Server Error",
              "message": "Неизвестная ошибка сервера. Попробуйте снова"
            }
            """;

    public static final String AUTH_RESPONSE_SUCCESS = """
            {
              "token": "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...",
              "refreshToken": "eyJhbGciOiJIUzUxMiIsInR5cCI6IkpXVCJ9...",
              "tokenType": "Bearer",
              "expiresIn": 900,
              "keycloakId": "550e8400-e29b-41d4-a716-446655440000",
              "email": "user@example.com"
            }
            """;

    private ApiExamples() {
    }
}

