package com.flowly.api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.OffsetDateTime;

@Schema(description = "Профиль текущего пользователя")
public record UserDto(
        @Schema(description = "Идентификатор пользователя", example = "1")
        Long id,

        @Schema(description = "Email (логин) пользователя", example = "user@example.com")
        String email,

        @Schema(description = "Базовая валюта пользователя (ISO 4217)", example = "BYN")
        String baseCurrency,

        @Schema(description = "Дата и время регистрации", example = "2026-10-01T12:00:00Z")
        OffsetDateTime createdAt
) {
}
