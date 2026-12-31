package com.flowly.currency.service;

import com.flowly.currency.model.response.RateHistoryResponse;

public interface RateHistoryService {

    RateHistoryResponse getRateHistory(String from, String to, String period);
}

