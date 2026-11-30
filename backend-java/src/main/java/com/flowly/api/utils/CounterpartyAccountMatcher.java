package com.flowly.api.utils;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.enums.AccountType;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Component
public class CounterpartyAccountMatcher {

    private static final List<String> SAVINGS_KEYWORDS = List.of("копилк", "вклад", "deposit", "сбережен");
    private static final List<String> CASH_KEYWORDS = List.of("наличн", "cash", "банкомат", "atm");

    public Optional<Account> suggestCounterpartyAccount(String merchant, String note, List<Account> candidateAccounts) {
        if (candidateAccounts == null || candidateAccounts.isEmpty()) {
            return Optional.empty();
        }

        String hint = buildNormalizedHint(merchant, note);
        if (hint.isEmpty()) {
            return Optional.empty();
        }

        Optional<Account> byExactName = candidateAccounts.stream()
                .filter(acc -> acc.getName() != null && hint.contains(acc.getName().toLowerCase(Locale.ROOT)))
                .findFirst();
        if (byExactName.isPresent()) {
            return byExactName;
        }

        if (containsAnyKeyword(hint, SAVINGS_KEYWORDS)) {
            return findFirstByType(candidateAccounts, AccountType.SAVINGS);
        }

        if (containsAnyKeyword(hint, CASH_KEYWORDS)) {
            return findFirstByType(candidateAccounts, AccountType.CASH);
        }

        return Optional.empty();
    }

    private String buildNormalizedHint(String merchant, String note) {
        String safeMerchant = merchant != null ? merchant : "";
        String safeNote = note != null ? note : "";
        return (safeMerchant + " " + safeNote).toLowerCase(Locale.ROOT).trim();
    }

    private boolean containsAnyKeyword(String text, List<String> keywords) {
        return keywords.stream().anyMatch(text::contains);
    }

    private Optional<Account> findFirstByType(List<Account> accounts, AccountType type) {
        return accounts.stream()
                .filter(acc -> acc.getType() == type)
                .findFirst();
    }
}