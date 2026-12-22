package com.flowly.auth.model.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Запрос на выход из системы и отзыв refresh-токена")
public record LogoutRequest(
        @Schema(description = "Refresh-токен завершаемой сессии")
        @NotBlank(message = "Refresh токен обязателен для заполнения")
        String refreshToken
) {
    @Override
    public String toString() {
        return "LogoutRequest[refreshToken=***]";
    }
}

