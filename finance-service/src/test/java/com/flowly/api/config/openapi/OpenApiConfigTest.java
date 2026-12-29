package com.flowly.api.config.openapi;

import com.flowly.api.config.openapi.paths.ApiPaths;
import io.swagger.v3.oas.models.OpenAPI;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Проверка конфигурации OpenAPI и отсутствия legacy auth в finance-service")
class OpenApiConfigTest {

    @Test
    @DisplayName("OpenApiConfig строит динамический tokenUrl и не регистрирует legacy auth-ответы")
    void customOpenApi_excludesLegacyAuthResponsesAndUsesDynamicTokenUrl() {
        OpenApiConfig config = new OpenApiConfig();
        OpenAPI api = config.customOpenAPI("https://sso.flowly.dev", "flowly");

        assertNotNull(api.getComponents());
        assertTrue(api.getComponents().getSecuritySchemes().containsKey("bearer_jwt"));
        assertTrue(api.getComponents().getSecuritySchemes().containsKey("keycloak_oauth"));
        assertEquals(
                "https://sso.flowly.dev/realms/flowly/protocol/openid-connect/token",
                api.getComponents().getSecuritySchemes().get("keycloak_oauth")
                        .getFlows().getClientCredentials().getTokenUrl()
        );

        assertFalse(api.getComponents().getResponses().containsKey("AuthSuccess"));
        assertFalse(api.getComponents().getResponses().containsKey("InvalidCredentials"));
        assertTrue(api.getComponents().getResponses().containsKey("Unauthorized"));
        assertTrue(api.getComponents().getResponses().containsKey("Forbidden"));
    }

    @Test
    @DisplayName("ApiPaths не содержит вынесенных путей AUTH и ADMIN_USERS, но содержит INTERNAL_USERS")
    void apiPaths_containsInternalUsersAndExcludesLegacyAuth() {
        Set<String> fieldNames = Arrays.stream(ApiPaths.class.getDeclaredFields())
                .map(Field::getName)
                .collect(Collectors.toSet());

        assertFalse(fieldNames.contains("AUTH"));
        assertFalse(fieldNames.contains("ADMIN_USERS"));
        assertTrue(fieldNames.contains("INTERNAL_USERS"));
        assertEquals("/internal/v1/users", ApiPaths.INTERNAL_USERS);
    }
}

