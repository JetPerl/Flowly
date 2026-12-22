package com.flowly.auth.model.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Результат успешной аутентификации или обновления токенов")
public record AuthResponse(
        @Schema(description = "JWT access-токен")
        String token,

        @Schema(description = "Refresh-токен для продления сессии")
        String refreshToken,

        @Schema(description = "Тип токена", example = "Bearer")
        String tokenType,

        @Schema(description = "Срок жизни access-токена в секундах", example = "900")
        Long expiresIn,

        @Schema(description = "Канонический идентификатор пользователя в Keycloak (sub UUID)", example = "550e8400-e29b-41d4-a716-446655440000")
        String keycloakId,

        @Schema(description = "Email пользователя", example = "user@example.com")
        String email
) {
    public AuthResponse(String token, String refreshToken, Long expiresIn, String keycloakId, String email) {
        this(token, refreshToken, "Bearer", expiresIn, keycloakId, email);
    }

    @Override
    public String toString() {
        return "AuthResponse[token=***, refreshToken=***, tokenType=" + tokenType
                + ", expiresIn=" + expiresIn + ", keycloakId=" + keycloakId + ", email=" + email + "]";
    }
}

