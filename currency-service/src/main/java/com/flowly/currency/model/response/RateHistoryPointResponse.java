package com.flowly.currency.model.response;

public record RateHistoryPointResponse(
        String date,
        double rate
) {
}

