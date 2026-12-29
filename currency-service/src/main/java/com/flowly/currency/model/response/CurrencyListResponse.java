package com.flowly.currency.model.response;

import java.util.List;

public record CurrencyListResponse(
        List<String> currencies
) {
}

