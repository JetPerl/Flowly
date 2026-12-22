package com.flowly.auth.model.request;

import com.flowly.auth.validation.ValidPassword;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Запрос на смену пароля текущего пользователя")
public record ChangePasswordRequest(
        @Schema(description = "Текущий пароль пользователя")
        @NotBlank(message = "Текущий пароль обязателен для заполнения")
        String currentPassword,

        @Schema(description = "Новый пароль (8–72 символа, минимум 1 латинская буква и 1 цифра, без пробелов)")
        @NotBlank(message = "Новый пароль обязателен для заполнения")
        @ValidPassword
        String newPassword
) {
    @Override
    public String toString() {
        return "ChangePasswordRequest[currentPassword=***, newPassword=***]";
    }
}

