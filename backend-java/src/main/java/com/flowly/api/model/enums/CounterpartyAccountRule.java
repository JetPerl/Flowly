package com.flowly.api.model.enums;

import lombok.Getter;

import java.util.Set;

public enum CounterpartyAccountRule {
    SAVINGS(AccountType.SAVINGS, Set.of("копилк", "вклад", "vklad", "deposit", "сбережен", "накопительн")),
    CASH(AccountType.CASH, Set.of("наличн", "cash", "банкомат", "atm", "терминал", "картсчет"), Set.of("6010", "6011", "6536"));

    @Getter
    private final AccountType accountType;
    private final Set<String> keywords;
    private final Set<String> mccCodes;

    CounterpartyAccountRule(AccountType accountType, Set<String> keywords) {
        this(accountType, keywords, Set.of());
    }

    CounterpartyAccountRule(AccountType accountType, Set<String> keywords, Set<String> mccCodes) {
        this.accountType = accountType;
        this.keywords = keywords;
        this.mccCodes = mccCodes;
    }

    public boolean matches(String normalizedHint, String mccCode) {
        boolean mccMatch = mccCode != null && mccCodes.contains(mccCode.trim());
        boolean keywordMatch = !normalizedHint.isEmpty() && keywords.stream().anyMatch(normalizedHint::contains);
        return mccMatch || keywordMatch;
    }
}
