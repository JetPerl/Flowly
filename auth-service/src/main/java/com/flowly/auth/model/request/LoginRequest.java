package com.flowly.auth.model.request;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Запрос на вход по email и паролю")
public record LoginRequest(
        @Schema(description = "Электронная почта пользователя", example = "user@example.com")
        @NotBlank(message = "Электронная почта обязательна для заполнения")
        @Email(message = "Некорректный формат адреса электронной почты")
        @Size(max = 255, message = "Длина электронной почты не должна превышать 255 символов")
        String email,

        @Schema(description = "Пароль пользователя")
        @NotBlank(message = "Пароль обязателен для заполнения")
        String password
) {
    @Override
    public String toString() {
        return "LoginRequest[email=" + email + ", password=***]";
    }
}

