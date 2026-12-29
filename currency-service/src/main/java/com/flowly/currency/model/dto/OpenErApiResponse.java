package com.flowly.currency.model.dto;

import java.math.BigDecimal;
import java.util.Map;

public record OpenErApiResponse(
        String result,
        Map<String, BigDecimal> rates
) {
}

