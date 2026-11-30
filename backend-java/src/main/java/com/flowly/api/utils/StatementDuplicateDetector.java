package com.flowly.api.utils;

import com.flowly.api.model.dto.ParserParsedOperation;
import com.flowly.api.model.entity.Operation;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.model.enums.TransferDirection;
import com.flowly.api.repository.OperationRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Component
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class StatementDuplicateDetector {

    static BigDecimal AMOUNT_MATCH_TOLERANCE = new BigDecimal("0.01");
    static long DATE_MATCH_WINDOW_DAYS = 2L;
    static long WINDOW_PADDING_BEFORE_DAYS = 3L;
    static long WINDOW_PADDING_AFTER_DAYS = 4L;

    OperationRepository operationRepository;

    public List<Operation> loadExistingWindow(Integer accountId, List<ParserParsedOperation> rawOperations) {
        if (rawOperations == null || rawOperations.isEmpty()) {
            return List.of();
        }

        LocalDate minDate = null;
        LocalDate maxDate = null;
        for (ParserParsedOperation op : rawOperations) {
            if (op.dateTime() != null) {
                LocalDate opDate = op.dateTime().toLocalDate();
                if (minDate == null || opDate.isBefore(minDate)) {
                    minDate = opDate;
                }
                if (maxDate == null || opDate.isAfter(maxDate)) {
                    maxDate = opDate;
                }
            }
        }

        if (minDate == null) {
            return List.of();
        }

        OffsetDateTime from = minDate.minusDays(WINDOW_PADDING_BEFORE_DAYS).atStartOfDay().atOffset(ZoneOffset.UTC);
        OffsetDateTime to = maxDate.plusDays(WINDOW_PADDING_AFTER_DAYS).atStartOfDay().atOffset(ZoneOffset.UTC);
        return operationRepository.findAllByAccountIdAndDateBetween(accountId, from, to);
    }

    public Optional<Operation> findDuplicate(
            OffsetDateTime parsedDate,
            BigDecimal parsedAmount,
            OperationType parsedType,
            TransferDirection transferDirection,
            List<Operation> existingOperations,
            Set<Integer> alreadyMatchedIds
    ) {
        if (parsedAmount == null || parsedDate == null || existingOperations.isEmpty()) {
            return Optional.empty();
        }

        OperationType expectedDbType = resolveExpectedDatabaseType(parsedType, transferDirection);
        LocalDate targetDay = parsedDate.toLocalDate();

        for (Operation existing : existingOperations) {
            if (existing.getId() == null || alreadyMatchedIds.contains(existing.getId())) {
                continue;
            }
            if (existing.getType() != expectedDbType || existing.getAmount() == null) {
                continue;
            }
            if (existing.getAmount().subtract(parsedAmount).abs().compareTo(AMOUNT_MATCH_TOLERANCE) > 0) {
                continue;
            }
            if (existing.getDate() != null) {
                long daysDiff = Math.abs(ChronoUnit.DAYS.between(existing.getDate().toLocalDate(), targetDay));
                if (daysDiff <= DATE_MATCH_WINDOW_DAYS) {
                    return Optional.of(existing);
                }
            }
        }

        return Optional.empty();
    }

    private OperationType resolveExpectedDatabaseType(OperationType parsedType, TransferDirection transferDirection) {
        boolean isIncoming = parsedType == OperationType.INCOME
                || (parsedType == OperationType.TRANSFER && transferDirection == TransferDirection.INCOMING);
        return isIncoming ? OperationType.INCOME : OperationType.EXPENSE;
    }
}
