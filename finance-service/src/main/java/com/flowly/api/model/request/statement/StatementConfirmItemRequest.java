package com.flowly.api.model.request.statement;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Подтверждённая пользователем операция из выписки для сохранения")
public record StatementConfirmItemRequest(
        @Schema(description = "Тип операции (INCOME, EXPENSE, TRANSFER)", example = "EXPENSE")
        @NotNull(message = "Тип операции обязателен")
        OperationType type,

        @Schema(description = "Направление перевода (OUTGOING или INCOMING)", example = "OUTGOING", nullable = true)
        TransferDirection transferDirection,

        @Schema(description = "Сумма операции", example = "42.50")
        @NotNull(message = "Сумма операции обязательна")
        @DecimalMin(value = "0.01", message = "Сумма операции должна быть больше 0")
        BigDecimal amount,

        @Schema(description = "ISO-код валюты", example = "BYN", nullable = true)
        String currency,

        @Schema(description = "ID категории (для INCOME/EXPENSE или перевода без второго счёта)", example = "1", nullable = true)
        Integer categoryId,

        @Schema(description = "ID второго счёта при создании парного перевода", example = "2", nullable = true)
        Integer relatedAccountId,

        @Schema(description = "Сумма на втором счёте при мультивалютном переводе", example = "15.00", nullable = true)
        BigDecimal targetAmount,

        @Schema(description = "Дата и время операции", example = "2026-11-26T14:30:00Z")
        @NotNull(message = "Дата и время операции обязательны")
        OffsetDateTime dateTime,

        @Schema(description = "Торговая точка или контрагент", example = "WILDBERRIES.BY", nullable = true)
        String merchant,

        @Schema(description = "Место совершения операции", example = "MINSK", nullable = true)
        String place,

        @Schema(description = "Получатель платежа", nullable = true)
        String recipient,

        @Schema(description = "Примечание к операции (до 255 символов)", example = "Оплата товаров", nullable = true)
        @Size(max = 255, message = "Примечание не должно превышать 255 символов")
        String note,

        @Schema(description = "Список идентификаторов меток", nullable = true)
        List<Long> tagIds
) {
}
