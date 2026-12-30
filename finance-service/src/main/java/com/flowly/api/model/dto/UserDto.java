package com.flowly.api.model.dto;

import com.flowly.api.model.enums.Gender;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.time.OffsetDateTime;

@Schema(description = "Профиль текущего пользователя")
public record UserDto(
        @Schema(description = "Идентификатор пользователя", example = "1")
        Long id,

        @Schema(description = "Email (логин) пользователя", example = "user@example.com")
        String email,

        @Schema(description = "Базовая валюта пользователя (ISO 4217)", example = "BYN")
        String baseCurrency,

        @Schema(description = "Имя пользователя", example = "Илья Бурнас", nullable = true)
        String fullName,

        @Schema(description = "Дата рождения (YYYY-MM-DD)", example = "2000-05-14", nullable = true)
        LocalDate birthDate,

        @Schema(description = "Пол пользователя", example = "MALE", nullable = true)
        Gender gender,

        @Schema(description = "Страна проживания", example = "Беларусь", nullable = true)
        String country,

        @Schema(description = "Относительный URL аватара", example = "/uploads/avatars/avatar.jpg", nullable = true)
        String avatarUrl,

        @Schema(description = "Пройден ли первичный инструктаж", example = "true")
        Boolean onboardingCompleted,

        @Schema(description = "Дата и время регистрации", example = "2026-10-01T12:00:00Z")
        OffsetDateTime createdAt
) {
}
