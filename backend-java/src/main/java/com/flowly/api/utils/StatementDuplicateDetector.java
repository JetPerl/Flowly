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
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class StatementDuplicateDetector {

    static BigDecimal AMOUNT_MATCH_TOLERANCE = new BigDecimal("0.01");
    static long DATE_MATCH_WINDOW_DAYS = 2L;
    static long WINDOW_PADDING_BEFORE_DAYS = 3L;
    static long WINDOW_PADDING_AFTER_DAYS = 4L;

    OperationRepository operationRepository;

    public List<Operation> loadExistingWindow(
            Integer accountId,
            List<ParserParsedOperation> rawOperations,
            ZoneId zoneId
    ) {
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

        ZoneId effectiveZone = zoneId != null ? zoneId : ZoneOffset.UTC;
        OffsetDateTime from = minDate.minusDays(WINDOW_PADDING_BEFORE_DAYS).atStartOfDay(effectiveZone).toOffsetDateTime();
        OffsetDateTime to = maxDate.plusDays(WINDOW_PADDING_AFTER_DAYS).atStartOfDay(effectiveZone).toOffsetDateTime();
        return operationRepository.findAllByAccountIdAndDateBetween(accountId, from, to);
    }

    public Optional<Operation> findDuplicate(
            OffsetDateTime parsedDate,
            BigDecimal parsedAmount,
            String parsedCurrency,
            String parsedMerchant,
            String parsedNote,
            OperationType parsedType,
            TransferDirection transferDirection,
            List<Operation> existingOperations,
            Set<Integer> alreadyMatchedIds,
            ZoneId zoneId
    ) {
        if (parsedAmount == null || parsedDate == null || existingOperations.isEmpty()) {
            return Optional.empty();
        }

        ZoneId effectiveZone = zoneId != null ? zoneId : ZoneOffset.UTC;
        OperationType expectedDbType = resolveExpectedDatabaseType(parsedType, transferDirection);
        LocalDate targetDay = parsedDate.atZoneSameInstant(effectiveZone).toLocalDate();
        String normParsedMerchant = MerchantCategoryHistoryResolver.normalizeMerchant(parsedMerchant);
        String normParsedNote = normalizeText(parsedNote);

        Operation fallbackCandidate = null;
        for (Operation existing : existingOperations) {
            if (existing.getId() == null || alreadyMatchedIds.contains(existing.getId())) {
                continue;
            }
            if (existing.getType() != expectedDbType || existing.getAmount() == null) {
                continue;
            }
            if (parsedCurrency != null && existing.getCurrency() != null
                    && !parsedCurrency.trim().equalsIgnoreCase(existing.getCurrency().trim())) {
                continue;
            }
            if (existing.getAmount().subtract(parsedAmount).abs().compareTo(AMOUNT_MATCH_TOLERANCE) > 0) {
                continue;
            }
            if (existing.getDate() == null) {
                continue;
            }

            LocalDate existingDay = existing.getDate().atZoneSameInstant(effectiveZone).toLocalDate();
            long daysDiff = Math.abs(ChronoUnit.DAYS.between(existingDay, targetDay));
            if (daysDiff > DATE_MATCH_WINDOW_DAYS) {
                continue;
            }

            String normExistingMerchant = MerchantCategoryHistoryResolver.normalizeMerchant(existing.getMerchant());
            if (!normParsedMerchant.isEmpty() && !normExistingMerchant.isEmpty()) {
                if (merchantsMatch(normParsedMerchant, normExistingMerchant)) {
                    return Optional.of(existing);
                }
                continue;
            }

            String normExistingNote = normalizeText(existing.getComment());
            if (!normParsedNote.isEmpty() && !normExistingNote.isEmpty() && normParsedNote.equals(normExistingNote)) {
                return Optional.of(existing);
            }

            // J-3: не создаём ложные дубли, если у распознанной операции пустой мерчант (regex-fallback),
            // а у существующей мерчант указан. Для ручных операций без мерчанта допускаем окно <= 1 дня.
            boolean allowFallback = false;
            if (normExistingMerchant.isEmpty() && !normParsedMerchant.isEmpty()) {
                allowFallback = daysDiff <= 1;
            } else if (normExistingMerchant.isEmpty() && normParsedMerchant.isEmpty()) {
                allowFallback = daysDiff == 0;
            }

            if (allowFallback && fallbackCandidate == null) {
                fallbackCandidate = existing;
            }
        }

        return Optional.ofNullable(fallbackCandidate);
    }

    private boolean merchantsMatch(String normParsed, String normExisting) {
        if (normParsed.equals(normExisting)) {
            return true;
        }
        Set<String> parsedTokens = tokenize(normParsed);
        Set<String> existingTokens = tokenize(normExisting);
        if (parsedTokens.isEmpty() || existingTokens.isEmpty()) {
            return false;
        }
        Set<String> smaller = parsedTokens.size() <= existingTokens.size() ? parsedTokens : existingTokens;
        Set<String> larger = parsedTokens.size() <= existingTokens.size() ? existingTokens : parsedTokens;
        boolean hasMeaningfulToken = smaller.stream().anyMatch(tok -> tok.length() >= 3);
        return hasMeaningfulToken && larger.containsAll(smaller);
    }

    private Set<String> tokenize(String normalized) {
        return Arrays.stream(normalized.split("\\s+"))
                .filter(tok -> !tok.isEmpty())
                .collect(Collectors.toSet());
    }

    private String normalizeText(String raw) {
        return raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
    }

    private OperationType resolveExpectedDatabaseType(OperationType parsedType, TransferDirection transferDirection) {
        boolean isIncoming = parsedType == OperationType.INCOME
                || (parsedType == OperationType.TRANSFER && transferDirection == TransferDirection.INCOMING);
        return isIncoming ? OperationType.INCOME : OperationType.EXPENSE;
    }
}
