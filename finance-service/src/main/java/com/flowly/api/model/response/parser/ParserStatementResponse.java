package com.flowly.api.model.response.parser;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.flowly.api.model.dto.ParserDiagnostics;
import com.flowly.api.model.dto.ParserNotice;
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

        @Schema(description = "IANA часовой пояс выписки, если явно задан банком", example = "Europe/Moscow", nullable = true)
        String statementTimezone,

        @Schema(description = "Дата начала периода выписки", example = "2026-11-01", nullable = true)
        LocalDate periodFrom,

        @Schema(description = "Дата окончания периода выписки", example = "2026-11-30", nullable = true)
        LocalDate periodTo,

        @Schema(description = "Маршрут парсера, которым обработан документ", example = "regex_fast_path", nullable = true)
        String parseRoute,

        @Schema(description = "Оценка качества разбора выписки (от 0.0 до 1.0)", example = "0.95", nullable = true)
        Double qualityScore,

        @Schema(description = "Сводка по балансу и оборотам")
        ParserStatementSummary summary,

        @Schema(description = "Предупреждения, возникшие при разборе и валидации")
        List<String> warnings,

        @Schema(description = "Структурированные пользовательские уведомления")
        List<ParserNotice> notices,

        @Schema(description = "Внутренняя диагностика парсера (только для серверного логирования)")
        ParserDiagnostics diagnostics,

        @Schema(description = "Список извлечённых операций")
        List<ParserParsedOperation> operations
) {
    public ParserStatementResponse(
            String bankName,
            String currency,
            LocalDate periodFrom,
            LocalDate periodTo,
            String parseRoute,
            Double qualityScore,
            ParserStatementSummary summary,
            List<String> warnings,
            List<ParserParsedOperation> operations
    ) {
        this(bankName, currency, null, periodFrom, periodTo, parseRoute, qualityScore, summary, warnings, List.of(), null, operations);
    }

    public ParserStatementResponse(
            String bankName,
            String currency,
            LocalDate periodFrom,
            LocalDate periodTo,
            ParserStatementSummary summary,
            List<String> warnings,
            List<ParserParsedOperation> operations
    ) {
        this(bankName, currency, null, periodFrom, periodTo, null, null, summary, warnings, List.of(), null, operations);
    }
}
