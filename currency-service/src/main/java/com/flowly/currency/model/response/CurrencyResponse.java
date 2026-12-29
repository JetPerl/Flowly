package com.flowly.currency.model.response;

import java.math.BigDecimal;

public record CurrencyResponse(
        String code,
        String name,
        String symbol,
        int decimalDigits,
        String countryCode,
        String flagEmoji,
        int sortOrder,
        BigDecimal rateToByn,
        boolean hasRate
) {
}

