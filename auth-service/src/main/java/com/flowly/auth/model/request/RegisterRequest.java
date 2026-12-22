package com.flowly.auth.model.request;

import com.flowly.auth.validation.ValidPassword;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Запрос на регистрацию нового пользователя")
public record RegisterRequest(
        @Schema(description = "Электронная почта пользователя", example = "user@example.com")
        @NotBlank(message = "Электронная почта обязательна для заполнения")
        @Email(message = "Некорректный формат адреса электронной почты")
        @Size(max = 255, message = "Длина электронной почты не должна превышать 255 символов")
        String email,

        @Schema(description = "Пароль (8–72 символа, минимум 1 латинская буква и 1 цифра, без пробелов)")
        @NotBlank(message = "Пароль обязателен для заполнения")
        @ValidPassword
        String password
) {
    @Override
    public String toString() {
        return "RegisterRequest[email=" + email + ", password=***]";
    }
}

