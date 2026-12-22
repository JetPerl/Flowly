package com.flowly.auth.model.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Запрос на обновление access-токена")
public record RefreshTokenRequest(
        @Schema(description = "Действующий refresh-токен")
        @NotBlank(message = "Refresh токен обязателен для заполнения")
        String refreshToken
) {
    @Override
    public String toString() {
        return "RefreshTokenRequest[refreshToken=***]";
    }
}

