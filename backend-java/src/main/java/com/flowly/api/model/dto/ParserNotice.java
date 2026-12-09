package com.flowly.api.model.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.swagger.v3.oas.annotations.media.Schema;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Пользовательское уведомление по результатам разбора выписки")
public record ParserNotice(
        @Schema(description = "Машиночитаемый код уведомления", example = "BALANCE_VARIANCE")
        String code,

        @Schema(description = "Уровень важности (info или attention)", example = "info")
        String severity,

        @Schema(description = "Понятный пользователю текст уведомления")
        String message
) {
}

