package com.flowly.currency.model.response;

import java.time.Instant;
import java.util.Map;

public record RatesSnapshotResponse(
        String baseCurrency,
        Instant updatedAt,
        Map<String, Double> rates
) {
}
