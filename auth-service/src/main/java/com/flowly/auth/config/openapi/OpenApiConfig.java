package com.flowly.auth.config.openapi;

import com.flowly.auth.model.response.AuthResponse;
import com.flowly.auth.model.response.HttpErrorResponse;
import io.swagger.v3.core.converter.ModelConverters;
import io.swagger.v3.core.converter.ResolvedSchema;
import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.OAuthFlow;
import io.swagger.v3.oas.models.security.OAuthFlows;
import io.swagger.v3.oas.models.security.SecurityScheme;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.ObjectMapper;

@Configuration
@RequiredArgsConstructor
@ConditionalOnProperty(name = "springdoc.api-docs.enabled", havingValue = "true")
@OpenAPIDefinition(
        info = @Info(
                title = "Flowly Auth Service",
                description = "Сервис аутентификации, регистрации и управления учётными записями",
                version = "1.0.0"
        ),
        security = {
                @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME),
                @SecurityRequirement(name = OpenApiConfig.SECURITY_SCHEME_NAME)
        }
)
public class OpenApiConfig {

    public static final String SECURITY_SCHEME_NAME = "keycloak_oauth";
    public static final String BEARER_SCHEME_NAME = "bearer_jwt";
    private static final String ERROR_SCHEMA_REF = "#/components/schemas/HttpErrorResponse";
    private static final String AUTH_SCHEMA_REF = "#/components/schemas/AuthResponse";

    private final ObjectMapper objectMapper;

    @Bean
    public OpenAPI customOpenAPI(
            @Value("${keycloak.server-url}") String keycloakServerUrl,
            @Value("${keycloak.realm}") String keycloakRealm
    ) {
        String tokenUrl = UriComponentsBuilder.fromUriString(keycloakServerUrl)
                .pathSegment("realms", keycloakRealm, "protocol", "openid-connect", "token")
                .build()
                .toUriString();

        Components components = new Components()
                .addSecuritySchemes(SECURITY_SCHEME_NAME, new SecurityScheme()
                        .type(SecurityScheme.Type.OAUTH2)
                        .flows(new OAuthFlows()
                                .password(new OAuthFlow().tokenUrl(tokenUrl).refreshUrl(tokenUrl))))
                .addSecuritySchemes(BEARER_SCHEME_NAME, new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT"))
                .addResponses("AuthSuccess", jsonResponse(
                        "Успешная аутентификация / выдача токенов",
                        AUTH_SCHEMA_REF,
                        ApiExamples.AUTH_RESPONSE_SUCCESS))
                .addResponses("BadRequest", errorResponse("Некорректный запрос", ApiExamples.STANDARD_BAD_REQUEST))
                .addResponses("Unauthorized", errorResponse("Пользователь не авторизован", ApiExamples.STANDARD_UNAUTHORIZED))
                .addResponses("InvalidCredentials", errorResponse("Неверные учётные данные или токен", ApiExamples.INVALID_CREDENTIALS))
                .addResponses("Forbidden", errorResponse("Доступ запрещён", ApiExamples.STANDARD_FORBIDDEN))
                .addResponses("NotFound", errorResponse("Ресурс не найден", ApiExamples.RESOURCE_NOT_FOUND))
                .addResponses("Conflict", errorResponse("Конфликт данных", ApiExamples.CONFLICT_RESPONSE))
                .addResponses("UnprocessableContent", errorResponse("Ошибка бизнес-логики", ApiExamples.BUSINESS_VALIDATION_ERROR))
                .addResponses("ServiceUnavailable", errorResponse("Сервис аутентификации временно недоступен", ApiExamples.SERVICE_UNAVAILABLE_ERROR))
                .addResponses("InternalServerError", errorResponse("Внутренняя ошибка сервера", ApiExamples.STANDARD_INTERNAL_ERROR));

        registerSchema(components, HttpErrorResponse.class);
        registerSchema(components, AuthResponse.class);

        return new OpenAPI().components(components);
    }

    private void registerSchema(Components components, Class<?> type) {
        ResolvedSchema resolvedSchema = ModelConverters.getInstance().readAllAsResolvedSchema(type);
        if (resolvedSchema.schema != null) {
            String schemaName = resolvedSchema.schema.getName() != null
                    ? resolvedSchema.schema.getName()
                    : type.getSimpleName();
            components.addSchemas(schemaName, resolvedSchema.schema);
        }
        if (resolvedSchema.referencedSchemas != null) {
            resolvedSchema.referencedSchemas.forEach(components::addSchemas);
        }
    }

    private ApiResponse errorResponse(String description, String exampleJson) {
        return jsonResponse(description, ERROR_SCHEMA_REF, exampleJson);
    }

    private ApiResponse jsonResponse(String description, String schemaRef, String exampleJson) {
        MediaType mediaType = new MediaType()
                .schema(new Schema<>().$ref(schemaRef))
                .example(objectMapper.readValue(exampleJson, Object.class));

        return new ApiResponse()
                .description(description)
                .content(new Content().addMediaType("application/json", mediaType));
    }
}

