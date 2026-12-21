package com.flowly.analytics.config.openapi;

import com.flowly.analytics.model.response.HttpErrorResponse;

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

    public static final String BUSINESS_VALIDATION_ERROR = """
            {
              "status": 422,
              "type": "Unprocessable Content",
              "message": "Нарушение бизнес-логики запроса"
            }
            """;

    public static final String STANDARD_INTERNAL_ERROR = """
            {
              "status": 500,
              "type": "Internal Server Error",
              "message": "Неизвестная ошибка сервера. Попробуйте снова"
            }
            """;

    private ApiExamples() {}
}
