package com.flowly.api.model.request.statement;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Запрос на подтверждение импорта выбранных операций из выписки")
public record StatementConfirmRequest(
        @Schema(description = "ID счёта, в который импортируются операции", example = "1")
        @NotNull(message = "Идентификатор счета обязателен")
        @Min(value = 1, message = "Идентификатор счета должен быть не менее 1")
        Integer accountId,

        @Schema(description = "Список подтверждённых операций")
        @NotEmpty(message = "Список операций для импорта не может быть пустым")
        @Valid
        List<StatementConfirmItemRequest> operations
) {
}
