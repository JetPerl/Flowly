package com.flowly.api.model.request.category;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Элемент нового порядка сортировки категории")
public record CategorySortOrderItem(
        @Schema(description = "ID категории", example = "12")
        @NotNull(message = "ID категории обязателен")
        @Min(value = 1, message = "ID категории должен быть не менее 1")
        Integer id,

        @Schema(description = "Новый порядок сортировки", example = "1")
        @NotNull(message = "Порядок сортировки обязателен")
        @Min(value = 0, message = "Порядок сортировки не может быть отрицательным")
        Integer sortOrder
) {
}

