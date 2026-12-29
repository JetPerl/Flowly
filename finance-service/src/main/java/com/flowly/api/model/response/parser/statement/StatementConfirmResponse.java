package com.flowly.api.model.response.parser.statement;

import com.flowly.api.model.response.operation.OperationResponse;
import io.swagger.v3.oas.annotations.media.Schema;

import java.math.BigDecimal;
import java.util.List;

@Schema(description = "Результат подтверждения импорта операций из выписки")
public record StatementConfirmResponse(
        @Schema(description = "ID обновлённого счёта", example = "1")
        Integer accountId,

        @Schema(description = "Всего импортировано записей", example = "23")
        int importedCount,

        @Schema(description = "Создано парных переводов", example = "2")
        int transfersCreatedCount,

        @Schema(description = "Создано одиночных операций (доходы/расходы)", example = "21")
        int singleOperationsCreatedCount,

        @Schema(description = "Актуальный баланс счёта после импорта", example = "980.20")
        BigDecimal updatedAccountBalance,

        @Schema(description = "Список созданных операций")
        List<OperationResponse> createdOperations
) {
}
