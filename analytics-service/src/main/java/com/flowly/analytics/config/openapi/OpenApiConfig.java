package com.flowly.analytics.config.openapi;

import com.flowly.analytics.model.response.HttpErrorResponse;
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
@ConditionalOnProperty(
        name = "springdoc.api-docs.enabled",
        havingValue = "true"
)
@OpenAPIDefinition(
        info = @Info(
                title = "Flowly Finance Analytics",
                description = "API для аналитики",
                version = "1.0.0"
        ),
        security = {
                @SecurityRequirement(name = OpenApiConfig.SECURITY_SCHEME_NAME),
                @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME)
        }
)
public class OpenApiConfig {

    static final String SECURITY_SCHEME_NAME = "keycloak_oauth";
    static final String BEARER_SCHEME_NAME = "bearer_jwt";
    private static final String ERROR_SCHEMA_REF = "#/components/schemas/HttpErrorResponse";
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
                                .clientCredentials(new OAuthFlow().tokenUrl(tokenUrl))))
                .addSecuritySchemes(BEARER_SCHEME_NAME, new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT"))
                .addResponses(
                        "BadRequest",
                        errorResponse(
                                "Некорректный запрос",
                                ApiExamples.STANDARD_BAD_REQUEST
                        )
                )
                .addResponses(
                        "Unauthorized",
                        errorResponse(
                                "Пользователь не авторизован",
                                ApiExamples.STANDARD_UNAUTHORIZED
                        )
                )
                .addResponses(
                        "Forbidden",
                        errorResponse(
                                "Доступ запрещен, недостаточно прав",
                                ApiExamples.STANDARD_FORBIDDEN
                        )
                )
                .addResponses(
                        "NotFound",
                        errorResponse(
                                "Ресурс не найден",
                                ApiExamples.RESOURCE_NOT_FOUND
                        )
                )
                .addResponses(
                        "UnprocessableContent",
                        errorResponse(
                                "Ошибка бизнес-логики",
                                ApiExamples.BUSINESS_VALIDATION_ERROR
                        )
                )
                .addResponses(
                        "InternalServerError",
                        errorResponse(
                                "Внутренняя ошибка сервера",
                                ApiExamples.STANDARD_INTERNAL_ERROR
                        )
                );

        ResolvedSchema resolvedSchema = ModelConverters.getInstance()
                .readAllAsResolvedSchema(HttpErrorResponse.class);

        if (resolvedSchema.schema != null) {
            String schemaName = resolvedSchema.schema.getName() != null
                    ? resolvedSchema.schema.getName()
                    : HttpErrorResponse.class.getSimpleName();
            components.addSchemas(schemaName, resolvedSchema.schema);
        }

        if (resolvedSchema.referencedSchemas != null) {
            resolvedSchema.referencedSchemas.forEach(components::addSchemas);
        }

        return new OpenAPI()
                .components(components);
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
