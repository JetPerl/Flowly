package com.flowly.api.model.response.parser;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.flowly.api.model.dto.ParserParsedOperation;
import com.flowly.api.model.dto.ParserStatementSummary;
import io.swagger.v3.oas.annotations.media.Schema;

import java.time.LocalDate;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Ответ микросервиса разбора банковской выписки")
public record ParserStatementResponse(
        @Schema(description = "Определённое наименование банка", example = "Альфа-Банк", nullable = true)
        String bankName,

        @Schema(description = "Основная валюта выписки", example = "BYN", nullable = true)
        String currency,

        @Schema(description = "Дата начала периода выписки", example = "2026-11-01", nullable = true)
        LocalDate periodFrom,

        @Schema(description = "Дата окончания периода выписки", example = "2026-11-30", nullable = true)
        LocalDate periodTo,

        @Schema(description = "Сводка по балансу и оборотам")
        ParserStatementSummary summary,

        @Schema(description = "Предупреждения, возникшие при разборе и валидации")
        List<String> warnings,

        @Schema(description = "Список извлечённых операций")
        List<ParserParsedOperation> operations
) {
}
