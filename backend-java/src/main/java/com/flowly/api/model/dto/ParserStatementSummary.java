package com.flowly.api.model.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;

@JsonIgnoreProperties(ignoreUnknown = true)
@Schema(description = "Сводные финансовые показатели и результат сверки баланса выписки")
public record ParserStatementSummary(
        @Schema(description = "Остаток средств на начало периода", example = "1250.50", nullable = true)
        BigDecimal openingBalance,

        @Schema(description = "Остаток средств на конец периода", example = "980.20", nullable = true)
        BigDecimal closingBalance,

        @Schema(description = "Общая сумма поступлений по выписке", example = "500.00", nullable = true)
        BigDecimal totalIncome,

        @Schema(description = "Общая сумма списаний по выписке", example = "770.30", nullable = true)
        BigDecimal totalExpense,

        @Schema(description = "Флаг математической сходимости баланса (opening + income - expense == closing)", example = "true")
        Boolean isBalanceVerified,

        @Schema(description = "Величина расхождения баланса", example = "0.00", nullable = true)
        BigDecimal discrepancy
) {
}
