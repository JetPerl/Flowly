package com.flowly.api.model.dto;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.enums.DuplicateStatus;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.OffsetDateTime;

@Schema(description = "Контекст обогащения строки операции при формировании предпросмотра выписки")
public record PreviewItemContext(
        @Schema(description = "Порядковый номер операции в выписке", example = "1")
        int index,

        @Schema(description = "Дата и время операции с часовым поясом", example = "2026-11-26T14:30:00Z")
        OffsetDateTime dateTime,

        @Schema(description = "Признак наличия точного времени операции в выписке", example = "true")
        boolean hasTime,

        @Schema(description = "Валюта импортируемого счёта по умолчанию", example = "BYN")
        String fallbackCurrency,

        @Schema(description = "Нормализованный тип операции", example = "EXPENSE")
        OperationType opType,

        @Schema(description = "Направление перевода относительно счёта выписки", example = "OUTGOING", nullable = true)
        TransferDirection transferDirection,

        @Schema(description = "Идентификатор подобранной категории", example = "1", nullable = true)
        Integer categoryId,

        @Schema(description = "Название подобранной категории", example = "Продукты питания", nullable = true)
        String categoryName,

        @Schema(description = "Предложенный связанный счёт для операции перевода", nullable = true)
        Account suggestedRelatedAccount,

        @Schema(description = "Результат проверки операции на дубликат", example = "NONE")
        DuplicateStatus duplicateStatus,

        @Schema(description = "Идентификатор найденной существующей операции-дубликата", example = "105", nullable = true)
        Integer existingOperationId
) {
}
