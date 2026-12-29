package com.flowly.api.model.request.category;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

@Schema(description = "Запрос на пакетное обновление порядка категорий")
public record CategoryReorderRequest(
        @Schema(description = "Список категорий с новым порядком сортировки")
        @NotEmpty(message = "Список категорий для сортировки не может быть пустым")
        @Size(max = 500, message = "Слишком много категорий в одном запросе")
        @Valid
        List<CategorySortOrderItem> items
) {
}

