package com.flowly.api.model.request.user;

import com.flowly.api.model.enums.Gender;
import com.flowly.api.validation.annotations.ValidStringField;
import com.flowly.api.validation.constraints.StringFieldConstraintType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

@Schema(description = "Запрос на обновление настроек профиля текущего пользователя")
public record UserUpdateRequest(
        @Schema(description = "Базовая валюта пользователя (3 латинские буквы ISO 4217)", example = "BYN", nullable = true)
        @ValidStringField(type = StringFieldConstraintType.CURRENCY_CODE, nullable = true)
        String baseCurrency,

        @Schema(description = "Имя пользователя (пустая строка очищает значение)", example = "Илья Бурнас", nullable = true)
        @Size(max = 100, message = "Имя не должно превышать 100 символов")
        String fullName,

        @Schema(description = "Дата рождения (YYYY-MM-DD)", example = "2000-05-14", nullable = true)
        LocalDate birthDate,

        @Schema(description = "Пол пользователя", example = "MALE", nullable = true)
        Gender gender,

        @Schema(description = "Страна проживания (пустая строка очищает значение)", example = "Беларусь", nullable = true)
        @Size(max = 100, message = "Название страны не должно превышать 100 символов")
        String country,

        @Schema(description = "Очистить дату рождения", nullable = true)
        Boolean clearBirthDate,

        @Schema(description = "Очистить пол", nullable = true)
        Boolean clearGender,

        @Schema(description = "Отметить прохождение первичного инструктажа", example = "true", nullable = true)
        Boolean onboardingCompleted
) {
    public UserUpdateRequest(String baseCurrency) {
        this(baseCurrency, null, null, null, null, null, null, null);
    }
}
