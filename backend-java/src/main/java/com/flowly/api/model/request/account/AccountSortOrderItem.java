package com.flowly.api.model.request.account;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Элемент нового порядка сортировки счета")
public record AccountSortOrderItem(
        @Schema(description = "ID счета", example = "12")
        @NotNull(message = "ID счета обязателен")
        @Min(value = 1, message = "ID счета должен быть не менее 1")
        Integer id,

        @Schema(description = "Новый порядок сортировки", example = "1")
        @NotNull(message = "Порядок сортировки обязателен")
        @Min(value = 0, message = "Порядок сортировки не может быть отрицательным")
        Integer sortOrder
) {
}

