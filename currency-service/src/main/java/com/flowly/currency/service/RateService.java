package com.flowly.currency.service;

import com.flowly.currency.model.response.InternalRatesResponse;
import com.flowly.currency.model.response.RatesSnapshotResponse;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

public interface RateService {

    Map<String, Double> getRatesMap();

    RatesSnapshotResponse getRatesSnapshot();

    InternalRatesResponse getInternalRates();

    Map<String, BigDecimal> getRatesDecimalMap();

    Instant getLastUpdatedAt();

    void refreshCache(Map<String, BigDecimal> nextRates, Instant updatedAt);

    BigDecimal convert(BigDecimal amount, String fromCurrency, String toCurrency);
}

