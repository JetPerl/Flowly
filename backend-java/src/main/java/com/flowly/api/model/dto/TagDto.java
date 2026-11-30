package com.flowly.api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Метка (тег) операции с учётом персональных настроек пользователя")
public record TagDto(
        @Schema(description = "Идентификатор метки", example = "1")
        Long id,

        @Schema(description = "Название метки", example = "Отпуск")
        String name,

        @Schema(description = "HEX-цвет метки", example = "#00B894", nullable = true)
        String color,

        @Schema(description = "Идентификатор иконки метки", example = "plane", nullable = true)
        String icon,

        @Schema(description = "Порядок сортировки", example = "1")
        Integer sortOrder,

        @Schema(description = "Признак системной (стандартной) метки", example = "true")
        Boolean isSystem,

        @Schema(description = "Признак наличия пользовательской кастомизации", example = "false")
        Boolean isCustomized,

        @Schema(description = "Признак скрытия метки для пользователя", example = "false")
        Boolean isHidden
) {
}
