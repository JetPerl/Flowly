package com.flowly.api.utils;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.enums.MerchantDictionary;
import com.flowly.api.model.enums.OperationType;
import com.flowly.api.repository.OperationRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

@Component
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class MerchantCategoryHistoryResolver {

    private static final int HISTORY_LIMIT = 1000;
    private static final Pattern COMBINING_DIACRITICS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern NON_ALPHANUMERIC_CHARS = Pattern.compile("[^a-zа-я0-9\\s]+");
    private static final Pattern TRAILING_STORE_NUM = Pattern.compile("(?:\\s+(?:no|n|num)?\\d{1,5})+$");

    OperationRepository operationRepository;

    public Map<MerchantTypeKey, Integer> buildUserHistoryMap(
            List<Account> userAccounts,
            Map<Integer, String> categoryNameById
    ) {
        if (userAccounts == null || userAccounts.isEmpty()) {
            return Map.of();
        }

        List<Integer> accountIds = userAccounts.stream()
                .map(Account::getId)
                .filter(Objects::nonNull)
                .toList();
        if (accountIds.isEmpty()) {
            return Map.of();
        }

        List<Object[]> rows = operationRepository.findMerchantCategoryHistory(
                accountIds,
                PageRequest.of(0, HISTORY_LIMIT)
        );
        if (rows == null || rows.isEmpty()) {
            return Map.of();
        }

        Map<MerchantTypeKey, Map<Integer, Integer>> votes = new HashMap<>();
        for (Object[] row : rows) {
            if (row == null || row.length < 3 || row[0] == null || row[1] == null || row[2] == null) {
                continue;
            }
            String normalizedMerchant = normalizeMerchant(String.valueOf(row[0]));
            if (normalizedMerchant.isEmpty()) {
                continue;
            }
            OperationType type = (OperationType) row[1];
            if (type == OperationType.TRANSFER) {
                continue;
            }
            Integer categoryId = ((Number) row[2]).intValue();
            String categoryName = categoryNameById.get(categoryId);
            if (categoryName == null || MerchantDictionary.GENERIC_CATEGORY_NAMES.contains(categoryName)) {
                continue;
            }

            MerchantTypeKey key = new MerchantTypeKey(normalizedMerchant, type);
            votes.computeIfAbsent(key, k -> new LinkedHashMap<>())
                    .merge(categoryId, 1, Integer::sum);
        }

        Map<MerchantTypeKey, Integer> resolved = new HashMap<>(votes.size());
        for (Map.Entry<MerchantTypeKey, Map<Integer, Integer>> entry : votes.entrySet()) {
            Integer bestCategoryId = null;
            int bestCount = -1;
            for (Map.Entry<Integer, Integer> catEntry : entry.getValue().entrySet()) {
                if (catEntry.getValue() > bestCount) {
                    bestCount = catEntry.getValue();
                    bestCategoryId = catEntry.getKey();
                }
            }
            if (bestCategoryId != null) {
                resolved.put(entry.getKey(), bestCategoryId);
            }
        }
        return resolved;
    }

    public Optional<Integer> resolveCategoryId(
            String merchant,
            OperationType opType,
            Map<MerchantTypeKey, Integer> historyMap
    ) {
        if (historyMap == null || historyMap.isEmpty() || opType == null || opType == OperationType.TRANSFER) {
            return Optional.empty();
        }
        String normalized = normalizeMerchant(merchant);
        if (normalized.isEmpty()) {
            return Optional.empty();
        }
        return Optional.ofNullable(historyMap.get(new MerchantTypeKey(normalized, opType)));
    }

    public static String normalizeMerchant(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String cleaned = raw.toLowerCase(Locale.ROOT)
                .replace('ё', 'е')
                .replace('ł', 'l')
                .replace("ß", "ss");
        // Fold Polish/European diacritics (ż->z, ą->a, ć->c, ę->e, ń->n, ó->o, ś->s, é->e, ä->a, etc.)
        // while preserving Cyrillic characters intact.
        cleaned = foldLatinDiacritics(cleaned);
        cleaned = NON_ALPHANUMERIC_CHARS.matcher(cleaned).replaceAll(" ").trim();
        if (cleaned.isEmpty()) {
            return "";
        }
        String[] parts = cleaned.split("\\s+");
        int start = 0;
        while (start < parts.length && MerchantDictionary.LEADING_PREFIXES.contains(parts[start])) {
            start++;
        }
        if (start >= parts.length) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = start; i < parts.length; i++) {
            if (i > start) {
                sb.append(' ');
            }
            sb.append(parts[i]);
        }
        return TRAILING_STORE_NUM.matcher(sb.toString()).replaceAll("").trim();
    }

    private static String foldLatinDiacritics(String input) {
        StringBuilder out = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char ch = input.charAt(i);
            if (ch >= 0x0400 && ch <= 0x04FF) {
                // Keep Cyrillic block untouched (avoid decomposing й into и + breve)
                out.append(ch);
            } else {
                String decomposed = Normalizer.normalize(String.valueOf(ch), Normalizer.Form.NFD);
                out.append(COMBINING_DIACRITICS.matcher(decomposed).replaceAll(""));
            }
        }
        return out.toString();
    }

    public record MerchantTypeKey(String normalizedMerchant, OperationType type) {
    }
}
