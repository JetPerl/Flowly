package com.flowly.analytics.config.openapi;

import io.swagger.v3.oas.models.OpenAPI;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("Конфигурация OpenAPI и валидность JSON-примеров (OpenApiConfig)")
class OpenApiConfigTest {

    @Test
    @DisplayName("Регистрирует схемы безопасности, стандартные ошибки и схему HttpErrorResponse")
    void shouldBuildValidOpenApiSpec() {

        OpenApiConfig config = new OpenApiConfig(new ObjectMapper());

        OpenAPI openAPI = config.customOpenAPI("http://localhost:8180", "flowly");

        assertThat(openAPI.getComponents()).isNotNull();

        assertThat(openAPI.getComponents().getSchemas())
                .containsKey("HttpErrorResponse");

        assertThat(openAPI.getComponents().getSecuritySchemes())
                .containsKeys(OpenApiConfig.SECURITY_SCHEME_NAME, OpenApiConfig.BEARER_SCHEME_NAME);

        assertThat(openAPI.getComponents().getSecuritySchemes()
                .get(OpenApiConfig.SECURITY_SCHEME_NAME)
                .getFlows()
                .getClientCredentials()
                .getTokenUrl())
                .isEqualTo("http://localhost:8180/realms/flowly/protocol/openid-connect/token");

        assertThat(openAPI.getComponents().getResponses())
                .containsKeys(
                        "BadRequest",
                        "Unauthorized",
                        "Forbidden",
                        "NotFound",
                        "UnprocessableContent",
                        "InternalServerError"
                );
    }
}
