package com.flowly.api.model.response.parser.statement;

import com.flowly.api.model.dto.ParserStatementSummary;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;

@Schema(description = "Результат предпросмотра разбора банковской выписки")
public record StatementPreviewResponse(
        @Schema(description = "ID импортируемого счёта", example = "1")
        Integer accountId,

        @Schema(description = "Название импортируемого счёта", example = "Основная карта")
        String accountName,

        @Schema(description = "Валюта импортируемого счёта", example = "BYN")
        String accountCurrency,

        @Schema(description = "Определённый банк", example = "Альфа-Банк", nullable = true)
        String bankName,

        @Schema(description = "Валюта выписки", example = "BYN")
        String statementCurrency,

        @Schema(description = "Начало периода выписки", example = "2026-11-01", nullable = true)
        LocalDate periodFrom,

        @Schema(description = "Конец периода выписки", example = "2026-11-30", nullable = true)
        LocalDate periodTo,

        @Schema(description = "Сводка по балансу и оборотам")
        ParserStatementSummary summary,

        @Schema(description = "Предупреждения при разборе")
        List<String> warnings,

        @Schema(description = "Общее количество распознанных операций", example = "25")
        int totalOperations,

        @Schema(description = "Количество потенциальных дубликатов", example = "2")
        int duplicateCount,

        @Schema(description = "Количество операций перевода", example = "3")
        int transferCount,

        @Schema(description = "Список операций для предпросмотра и редактирования")
        List<StatementPreviewItemResponse> operations
) {
}
