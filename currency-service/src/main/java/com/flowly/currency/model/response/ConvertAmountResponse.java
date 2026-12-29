package com.flowly.currency.model.response;

import java.math.BigDecimal;

public record ConvertAmountResponse(
        BigDecimal originalAmount,
        String fromCurrency,
        String toCurrency,
        BigDecimal convertedAmount
) {
}

