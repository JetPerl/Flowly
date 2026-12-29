package com.flowly.api.model.request.account;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

@Schema(description = "Запрос на пакетное обновление порядка счетов")
public record AccountReorderRequest(
        @Schema(description = "Список счетов с новым порядком сортировки")
        @NotEmpty(message = "Список счетов для сортировки не может быть пустым")
        @Size(max = 500, message = "Слишком много счетов в одном запросе")
        @Valid
        List<AccountSortOrderItem> items
) {
}

