package com.flowly.api.model.request.user;

import com.flowly.api.validation.annotations.ValidStringField;
import com.flowly.api.validation.constraints.StringFieldConstraintType;
import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Запрос на обновление настроек профиля текущего пользователя")
public record UserUpdateRequest(
        @Schema(description = "Базовая валюта пользователя (3 латинские буквы ISO 4217)", example = "BYN", nullable = true)
        @ValidStringField(type = StringFieldConstraintType.CURRENCY_CODE, nullable = true)
        String baseCurrency
) {
}
