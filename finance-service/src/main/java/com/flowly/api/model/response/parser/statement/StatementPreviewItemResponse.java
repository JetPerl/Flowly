package com.flowly.api.model.response.parser.statement;

import com.flowly.api.model.enums.DuplicateStatus;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Schema(description = "Элемент предпросмотра операции из банковской выписки")
public record StatementPreviewItemResponse(
        @Schema(description = "Порядковый номер строки в выписке", example = "1")
        int index,

        @Schema(description = "Дата и время операции", example = "2026-11-26T14:30:00Z")
        OffsetDateTime dateTime,

        @Schema(description = "Признак наличия точного времени в выписке (false — только дата)", example = "true")
        boolean hasTime,

        @Schema(description = "Сумма операции", example = "42.50")
        BigDecimal amount,

        @Schema(description = "ISO-код валюты", example = "BYN")
        String currency,

        @Schema(description = "Исходная сумма операции (если отличается от валюты счёта)", example = "10.00", nullable = true)
        BigDecimal originalAmount,

        @Schema(description = "Исходная валюта операции", example = "EUR", nullable = true)
        String originalCurrency,

        @Schema(description = "Тип операции", example = "EXPENSE")
        OperationType type,

        @Schema(description = "Направление перевода (OUTGOING или INCOMING)", example = "OUTGOING", nullable = true)
        TransferDirection transferDirection,

        @Schema(description = "Контрагент или торговая точка", example = "WILDBERRIES.BY", nullable = true)
        String merchant,

        @Schema(description = "Город", example = "MINSK", nullable = true)
        String city,

        @Schema(description = "MCC-код", example = "5411", nullable = true)
        String mcc,

        @Schema(description = "Предложенный ID категории", example = "1", nullable = true)
        Integer suggestedCategoryId,

        @Schema(description = "Название предложенной категории", example = "Продукты питания", nullable = true)
        String suggestedCategoryName,

        @Schema(description = "Предложенный ID второго счёта для перевода", example = "2", nullable = true)
        Integer suggestedRelatedAccountId,

        @Schema(description = "Название предложенного второго счёта", example = "Копилка", nullable = true)
        String suggestedRelatedAccountName,

        @Schema(description = "Примечание к операции", example = "Оплата покупок", nullable = true)
        String note,

        @Schema(description = "Признак незавершённой операции (в обработке)", example = "false")
        boolean isPending,

        @Schema(description = "Уверенность распознавания (0.0–1.0)", example = "0.95")
        double confidence,

        @Schema(description = "Статус проверки на дубликат", example = "NONE")
        DuplicateStatus duplicateStatus,

        @Schema(description = "ID существующей похожей операции в БД", example = "105", nullable = true)
        Integer existingOperationId,

        @Schema(description = "Выбрана ли строка для импорта по умолчанию", example = "true")
        boolean selectedByDefault
) {
}
