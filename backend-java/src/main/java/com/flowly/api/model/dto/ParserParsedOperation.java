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

        @Schema(description = "Признак наличия точного времени операции в выписке (false — только дата)", example = "true", nullable = true)
        Boolean hasTime,

        @Schema(description = "Сумма операции (строго положительное значение)", example = "42.50")
        BigDecimal amount,

        @Schema(description = "ISO-код валюты операции", example = "BYN")
        String currency,

        @Schema(description = "Исходная сумма в валюте совершения операции (если отличается от валюты счёта)", example = "10.00", nullable = true)
        BigDecimal originalAmount,

        @Schema(description = "Исходный ISO-код валюты совершения операции", example = "EUR", nullable = true)
        String originalCurrency,

        @Schema(description = "Тип операции (INCOME, EXPENSE, TRANSFER)", example = "EXPENSE")
        OperationType type,

        @Schema(description = "Направление перевода относительно счёта выписки (OUTGOING или INCOMING)", example = "OUTGOING", nullable = true)
        TransferDirection transferDirection,

        @Schema(description = "Название торговой точки или контрагента", example = "WILDBERRIES.BY", nullable = true)
        String merchant,

        @Schema(description = "Банковский тип или категория операции из выписки", example = "Супермаркеты", nullable = true)
        String operationKind,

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
    public ParserParsedOperation(
            LocalDateTime dateTime,
            Boolean hasTime,
            BigDecimal amount,
            String currency,
            BigDecimal originalAmount,
            String originalCurrency,
            OperationType type,
            TransferDirection transferDirection,
            String merchant,
            String city,
            String mcc,
            Integer suggestedCategoryId,
            String note,
            Boolean isPending,
            Double confidence
    ) {
        this(dateTime, hasTime, amount, currency, originalAmount, originalCurrency, type, transferDirection, merchant, null, city, mcc, suggestedCategoryId, note, isPending, confidence);
    }

    public ParserParsedOperation(
            LocalDateTime dateTime,
            BigDecimal amount,
            String currency,
            BigDecimal originalAmount,
            String originalCurrency,
            OperationType type,
            TransferDirection transferDirection,
            String merchant,
            String city,
            String mcc,
            Integer suggestedCategoryId,
            String note,
            Boolean isPending,
            Double confidence
    ) {
        this(dateTime, null, amount, currency, originalAmount, originalCurrency, type, transferDirection, merchant, null, city, mcc, suggestedCategoryId, note, isPending, confidence);
    }

    public ParserParsedOperation(
            LocalDateTime dateTime,
            BigDecimal amount,
            String currency,
            OperationType type,
            TransferDirection transferDirection,
            String merchant,
            String city,
            String mcc,
            Integer suggestedCategoryId,
            String note,
            Boolean isPending,
            Double confidence
    ) {
        this(dateTime, null, amount, currency, null, null, type, transferDirection, merchant, null, city, mcc, suggestedCategoryId, note, isPending, confidence);
    }
}
