package com.flowly.currency.model.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

public record InternalRatesResponse(
        String baseCurrency,
        Instant updatedAt,
        Map<String, BigDecimal> rates
) {
}

