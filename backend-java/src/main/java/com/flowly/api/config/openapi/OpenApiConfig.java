package com.flowly.api.config.openapi;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.OAuthFlow;
import io.swagger.v3.oas.models.security.OAuthFlows;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.util.UriComponentsBuilder;

@Configuration
@ConditionalOnProperty(name = "springdoc.api-docs.enabled", havingValue = "true")
@OpenAPIDefinition(
        info = @Info(
                title = "Flowly Finance API",
                description = "API для управления личными финансами",
                version = "1.0.0"
        ),
        security = {
                @SecurityRequirement(name = OpenApiConfig.BEARER_SCHEME_NAME),
                @SecurityRequirement(name = OpenApiConfig.SECURITY_SCHEME_NAME)
        }
)
public class OpenApiConfig {

    static final String SECURITY_SCHEME_NAME = "keycloak_oauth";
    static final String BEARER_SCHEME_NAME = "bearer_jwt";

    @Bean
    public OpenAPI customOpenAPI(
            @Value("${keycloak.server-url}") String keycloakServerUrl,
            @Value("${keycloak.realm}") String keycloakRealm
    ) {
        String tokenUrl = UriComponentsBuilder.fromUriString(keycloakServerUrl)
                .pathSegment("realms", keycloakRealm, "protocol", "openid-connect", "token")
                .build()
                .toUriString();

        return new OpenAPI()
                .components(new Components()
                        .addSecuritySchemes(BEARER_SCHEME_NAME, new SecurityScheme()
                                .type(SecurityScheme.Type.HTTP)
                                .scheme("bearer")
                                .bearerFormat("JWT"))
                        .addSecuritySchemes(SECURITY_SCHEME_NAME, new SecurityScheme()
                                .type(SecurityScheme.Type.OAUTH2)
                                .flows(new OAuthFlows()
                                        .clientCredentials(new OAuthFlow().tokenUrl(tokenUrl))))
                        .addResponses(
                                "BadRequest",
                                jsonResponse("Некорректный запрос", ApiExamples.STANDARD_BAD_REQUEST)
                        )
                        .addResponses(
                                "Unauthorized",
                                jsonResponse("Пользователь не авторизован", ApiExamples.STANDARD_UNAUTHORIZED)
                        )
                        .addResponses(
                                "Forbidden",
                                jsonResponse("Доступ запрещен, недостаточно прав", ApiExamples.STANDARD_FORBIDDEN)
                        )
                        .addResponses(
                                "NotFound",
                                jsonResponse("Ресурс не найден", ApiExamples.RESOURCE_NOT_FOUND)
                        )
                        .addResponses(
                                "Conflict",
                                jsonResponse("Конфликт данных", ApiExamples.CONFLICT_RESPONSE)
                        )
                        .addResponses(
                                "UnprocessableEntity",
                                jsonResponse("Ошибка бизнес-логики", ApiExamples.BUSINESS_VALIDATION_ERROR)
                        )
                        .addResponses(
                                "InternalServerError",
                                jsonResponse("Внутренняя ошибка сервера", ApiExamples.STANDARD_INTERNAL_ERROR)
                        )
                        .addResponses(
                                "OperationsPageSuccess",
                                jsonResponse("Список операций успешно получен", ApiExamples.OPERATIONS_PAGE_SUCCESS)
                        )
                        .addResponses(
                                "AccountsListSuccess",
                                jsonResponse("Список счетов успешно получен", ApiExamples.ACCOUNTS_LIST_SUCCESS)
                        )
                        .addResponses(
                                "RatesListSuccess",
                                jsonResponse("Курсы успешно получены", ApiExamples.RATES_LIST_SUCCESS)
                        )
                        .addResponses(
                                "OperationDetailsSuccess",
                                jsonResponse("Операция успешно получена", ApiExamples.OPERATION_DETAILS_SUCCESS)
                        )
                        .addResponses(
                                "CategoriesListSuccess",
                                jsonResponse("Список категорий успешно получен", ApiExamples.CATEGORIES_LIST_SUCCESS)
                        )
                        .addResponses(
                                "CategoryDetailsSuccess",
                                jsonResponse("Данные категории успешно получены", ApiExamples.CATEGORY_DETAILS_SUCCESS)
                        )
                        .addResponses(
                                "TagsListSuccess",
                                jsonResponse("Список меток успешно получен", ApiExamples.TAGS_LIST_SUCCESS)
                        )
                        .addResponses(
                                "TagDetailsSuccess",
                                jsonResponse("Данные метки успешно получены", ApiExamples.TAG_DETAILS_SUCCESS)
                        )
                        .addResponses(
                                "AccountDetailsSuccess",
                                jsonResponse("Данные счета успешно получены", ApiExamples.ACCOUNT_DETAILS_SUCCESS)
                        )
                );
    }

    private ApiResponse jsonResponse(String description, String example) {
        return new ApiResponse()
                .description(description)
                .content(new Content().addMediaType("application/json",
                        new MediaType().example(example)));
    }
}
