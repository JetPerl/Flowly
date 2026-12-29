package com.flowly.api.utils;

import com.flowly.api.model.entity.Account;
import com.flowly.api.model.enums.AccountType;
import com.flowly.api.model.enums.CounterpartyAccountRule;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Component
public class CounterpartyAccountMatcher {

    public Optional<Account> suggestCounterpartyAccount(
            String merchant,
            String note,
            String mcc,
            List<Account> candidateAccounts
    ) {
        return suggestCounterpartyAccount(merchant, note, mcc, null, null, candidateAccounts);
    }

    public Optional<Account> suggestCounterpartyAccount(
            String merchant,
            String note,
            String mcc,
            String preferredCurrency,
            List<Account> candidateAccounts
    ) {
        return suggestCounterpartyAccount(merchant, note, mcc, preferredCurrency, null, candidateAccounts);
    }

    public Optional<Account> suggestCounterpartyAccount(
            String merchant,
            String note,
            String mcc,
            String preferredCurrency,
            String targetCurrencyHint,
            List<Account> candidateAccounts
    ) {
        if (candidateAccounts == null || candidateAccounts.isEmpty()) {
            return Optional.empty();
        }

        String hint = buildNormalizedHint(merchant, note);

        // 1) Exact account name match inside description
        if (!hint.isEmpty()) {
            Optional<Account> byExactName = candidateAccounts.stream()
                    .filter(acc -> acc.getName() != null && !acc.getName().isBlank()
                            && hint.contains(acc.getName().toLowerCase(Locale.ROOT)))
                    .findFirst();
            if (byExactName.isPresent()) {
                return byExactName;
            }
        }

        // 2) FX currency exchange matching (e.g., Revolut "Exchange to PLN" with originalCurrency=PLN -> user's PLN account)
        if (targetCurrencyHint != null && !targetCurrencyHint.isBlank()
                && (preferredCurrency == null || !targetCurrencyHint.equalsIgnoreCase(preferredCurrency))
                && isFxExchangeHint(hint)) {
            String targetCur = targetCurrencyHint.trim().toUpperCase(Locale.ROOT);
            List<Account> matchingCurrencyAccounts = candidateAccounts.stream()
                    .filter(acc -> acc.getCurrency() != null && targetCur.equalsIgnoreCase(acc.getCurrency().trim()))
                    .toList();
            if (matchingCurrencyAccounts.size() == 1) {
                return Optional.of(matchingCurrencyAccounts.getFirst());
            }
            Optional<Account> cardOrBankMatch = matchingCurrencyAccounts.stream()
                    .filter(acc -> acc.getType() != AccountType.CASH)
                    .findFirst();
            if (cardOrBankMatch.isPresent()) {
                return cardOrBankMatch;
            }
        }

        // 3) Account-type rules (SAVINGS / CASH / MCC 6010/6011/6536)
        return Arrays.stream(CounterpartyAccountRule.values())
                .filter(rule -> rule.matches(hint, mcc))
                .map(rule -> findFirstByType(candidateAccounts, rule.getAccountType(), preferredCurrency))
                .flatMap(Optional::stream)
                .findFirst();
    }

    private boolean isFxExchangeHint(String hint) {
        return hint.contains("exchange") || hint.contains("обмен") || hint.contains("wymiana");
    }

    private String buildNormalizedHint(String merchant, String note) {
        String safeMerchant = merchant != null ? merchant : "";
        String safeNote = note != null ? note : "";
        return (safeMerchant + " " + safeNote).toLowerCase(Locale.ROOT).trim();
    }

    private Optional<Account> findFirstByType(List<Account> accounts, AccountType type, String preferredCurrency) {
        if (preferredCurrency != null && !preferredCurrency.isBlank()) {
            Optional<Account> sameCurrency = accounts.stream()
                    .filter(acc -> acc.getType() == type
                            && acc.getCurrency() != null
                            && preferredCurrency.equalsIgnoreCase(acc.getCurrency().trim()))
                    .findFirst();
            if (sameCurrency.isPresent() || type == AccountType.CASH) {
                return sameCurrency;
            }
        }
        return accounts.stream()
                .filter(acc -> acc.getType() == type)
                .findFirst();
    }
}
