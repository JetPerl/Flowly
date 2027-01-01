package com.flowly.currency.model.response;

import java.util.List;

public record RateHistoryResponse(
        String from,
        String to,
        String period,
        double currentRate,
        double startRate,
        double minRate,
        double maxRate,
        double changeAbsolute,
        double changePercent,
        List<RateHistoryPointResponse> points
) {
}

