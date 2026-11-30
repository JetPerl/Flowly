package com.flowly.api.model.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Распознанная операция из банковской выписки")
public record ParserParsedOperation(
        @Schema(description = "Дата и время совершения операции", example = "2026-11-26T14:30:00")
        LocalDateTime dateTime,

        @Schema(description = "Сумма операции (строго положительное значение)", example = "42.50")
        BigDecimal amount,

        @Schema(description = "ISO-код валюты операции", example = "BYN")
        String currency,

        @Schema(description = "Тип операции (INCOME, EXPENSE, TRANSFER)", example = "EXPENSE")
        OperationType type,

        @Schema(description = "Направление перевода относительно счёта выписки (OUTGOING или INCOMING)", example = "OUTGOING", nullable = true)
        TransferDirection transferDirection,

        @Schema(description = "Название торговой точки или контрагента", example = "WILDBERRIES.BY", nullable = true)
        String merchant,

        @Schema(description = "Город совершения операции", example = "MINSK", nullable = true)
        String city,

        @Schema(description = "MCC-код операции (4 цифры)", example = "5411", nullable = true)
        String mcc,

        @Schema(description = "Предложенный идентификатор категории", example = "1", nullable = true)
        Integer suggestedCategoryId,

        @Schema(description = "Примечание или назначение платежа", example = "Оплата товаров", nullable = true)
        String note,

        @Schema(description = "Флаг операции в обработке (авторизация без списания)", example = "false")
        Boolean isPending,

        @Schema(description = "Оценка уверенности распознавания (от 0.0 до 1.0)", example = "0.95")
        Double confidence
) {
}
