package com.flowly.currency.service.impl;

import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.exception.BusinessValidationException;
import com.flowly.currency.model.entity.ExchangeRate;
import com.flowly.currency.model.response.InternalRatesResponse;
import com.flowly.currency.model.response.RatesSnapshotResponse;
import com.flowly.currency.repository.ExchangeRateRepository;
import com.flowly.currency.service.RateService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Service
@Slf4j
@RequiredArgsConstructor
public class RateServiceImpl implements RateService {

    private final ExchangeRateRepository exchangeRateRepository;
    private final RatesProperties ratesProperties;

    private final Map<String, BigDecimal> ratesCache = new ConcurrentHashMap<>();
    private volatile Instant lastUpdatedAt = Instant.EPOCH;

    @Override
    public Map<String, Double> getRatesMap() {
        ensureLoadedFromDb();
        Map<String, Double> snapshot = new HashMap<>(ratesCache.size());
        ratesCache.forEach((code, rate) -> snapshot.put(code, rate.doubleValue()));
        return Collections.unmodifiableMap(snapshot);
    }

    @Override
    public RatesSnapshotResponse getRatesSnapshot() {
        return new RatesSnapshotResponse(
                ratesProperties.baseCurrency(),
                lastUpdatedAt.equals(Instant.EPOCH) ? null : lastUpdatedAt,
                getRatesMap()
        );
    }

    @Override
    public InternalRatesResponse getInternalRates() {
        ensureLoadedFromDb();
        return new InternalRatesResponse(
                ratesProperties.baseCurrency(),
                lastUpdatedAt.equals(Instant.EPOCH) ? null : lastUpdatedAt,
                getRatesDecimalMap()
        );
    }

    @Override
    public Map<String, BigDecimal> getRatesDecimalMap() {
        ensureLoadedFromDb();
        return Collections.unmodifiableMap(new HashMap<>(ratesCache));
    }

    @Override
    public Instant getLastUpdatedAt() {
        return lastUpdatedAt;
    }

    @Override
    public void refreshCache(Map<String, BigDecimal> nextRates, Instant updatedAt) {
        if (nextRates == null || nextRates.isEmpty()) {
            return;
        }
        nextRates.forEach((code, rate) -> {
            if (code != null && rate != null && rate.compareTo(BigDecimal.ZERO) > 0) {
                ratesCache.put(code.trim().toUpperCase(), rate);
            }
        });
        ratesCache.put(ratesProperties.baseCurrency(), BigDecimal.ONE);
        if (updatedAt != null) {
            this.lastUpdatedAt = updatedAt;
        }
    }

    @Override
    public BigDecimal convert(BigDecimal amount, String fromCurrency, String toCurrency) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) == 0) {
            return BigDecimal.ZERO;
        }
        if (fromCurrency == null || toCurrency == null || fromCurrency.equalsIgnoreCase(toCurrency)) {
            return amount;
        }

        ensureLoadedFromDb();
        String normalizedFrom = fromCurrency.trim().toUpperCase();
        String normalizedTo = toCurrency.trim().toUpperCase();

        BigDecimal fromRate = ratesCache.get(normalizedFrom);
        BigDecimal toRate = ratesCache.get(normalizedTo);

        if (fromRate == null || fromRate.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Не найден курс для валюты: " + fromCurrency);
        }
        if (toRate == null || toRate.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Не найден курс для валюты: " + toCurrency);
        }

        BigDecimal amountInBase = amount.multiply(fromRate);
        return amountInBase.divide(toRate, 2, RoundingMode.HALF_UP);
    }

    private void ensureLoadedFromDb() {
        if (!ratesCache.isEmpty()) {
            return;
        }
        synchronized (this) {
            if (!ratesCache.isEmpty()) {
                return;
            }
            List<ExchangeRate> stored = exchangeRateRepository.findAll();
            Instant latest = Instant.EPOCH;
            for (ExchangeRate rate : stored) {
                if (rate.getCurrencyCode() != null && rate.getRateToBase() != null
                        && rate.getRateToBase().compareTo(BigDecimal.ZERO) > 0) {
                    ratesCache.put(rate.getCurrencyCode().toUpperCase(), rate.getRateToBase());
                    if (rate.getUpdatedAt() != null && rate.getUpdatedAt().toInstant().isAfter(latest)) {
                        latest = rate.getUpdatedAt().toInstant();
                    }
                }
            }
            ratesCache.putIfAbsent(ratesProperties.baseCurrency(), BigDecimal.ONE);
            if (!latest.equals(Instant.EPOCH)) {
                this.lastUpdatedAt = latest;
            }
            log.info("Кэш курсов валют прогрет из БД. Валют в кэше: {}", ratesCache.size());
        }
    }
}

