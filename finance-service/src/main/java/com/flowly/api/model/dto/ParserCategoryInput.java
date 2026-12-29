package com.flowly.api.model.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Категория пользователя, передаваемая в сервис разбора выписок")
public record ParserCategoryInput(
        @Schema(description = "Идентификатор категории", example = "1")
        Long id,

        @Schema(description = "Название категории", example = "Продукты питания")
        String name,

        @Schema(description = "Тип категории (INCOME или EXPENSE)", example = "EXPENSE")
        String type,

        @Schema(description = "Название родительской категории", example = "Еда и напитки", nullable = true)
        String parentName
) {
}
