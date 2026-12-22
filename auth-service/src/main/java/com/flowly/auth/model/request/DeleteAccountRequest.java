package com.flowly.auth.model.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Запрос на удаление собственного аккаунта с подтверждением пароля")
public record DeleteAccountRequest(
        @Schema(description = "Текущий пароль для подтверждения удаления аккаунта")
        @NotBlank(message = "Пароль обязателен для подтверждения удаления аккаунта")
        String password
) {
    @Override
    public String toString() {
        return "DeleteAccountRequest[password=***]";
    }
}

