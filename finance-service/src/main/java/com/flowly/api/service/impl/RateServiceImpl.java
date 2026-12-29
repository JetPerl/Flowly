package com.flowly.api.service.impl;

import com.flowly.api.client.CurrencyServiceClient;
import com.flowly.api.exception.BusinessValidationException;
import com.flowly.api.service.RateService;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Сервис локального кэша курсов валют в {@code finance-service}, синхронизируемого с {@code currency-service}.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class RateServiceImpl implements RateService {

    private final Map<String, BigDecimal> ratesCache = new ConcurrentHashMap<>();
    private final CurrencyServiceClient currencyServiceClient;

    @PostConstruct
    public void init() {
        ratesCache.put("BYN", BigDecimal.ONE);
        updateRates();
    }

    @Override
    @Scheduled(
            fixedRateString = "${app.currency-service.refresh-interval-ms:300000}",
            initialDelayString = "${app.currency-service.refresh-interval-ms:300000}"
    )
    public void updateRates() {
        try {
            log.info("Запрос актуальных курсов валют из currency-service...");
            CurrencyServiceClient.InternalRatesResponse response = currencyServiceClient.fetchRates();
            if (response != null && response.rates() != null && !response.rates().isEmpty()) {
                ratesCache.put("BYN", BigDecimal.ONE);
                response.rates().forEach((code, rate) -> {
                    if (code != null && rate != null && rate.compareTo(BigDecimal.ZERO) > 0) {
                        ratesCache.put(code.trim().toUpperCase(), rate);
                    }
                });
                log.info("Курсы валют из currency-service обновлены. Валют в кэше: {}", ratesCache.size());
            }
        } catch (Exception e) {
            log.error("Ошибка при получении курсов валют из currency-service: {}", e.getMessage());
            applyFallbackDefaults();
        }
    }

    @Override
    public Map<String, Double> getCachedRates() {
        Map<String, Double> snapshot = new HashMap<>(ratesCache.size());
        ratesCache.forEach((code, rate) -> snapshot.put(code, rate.doubleValue()));
        return Collections.unmodifiableMap(snapshot);
    }

    @Override
    public BigDecimal convert(BigDecimal amount, String fromCurrency, String toCurrency) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) == 0) {
            return BigDecimal.ZERO;
        }
        if (fromCurrency == null || toCurrency == null || fromCurrency.equalsIgnoreCase(toCurrency)) {
            return amount;
        }

        String normalizedFrom = fromCurrency.trim().toUpperCase();
        String normalizedTo = toCurrency.trim().toUpperCase();

        BigDecimal fromRate = ratesCache.get(normalizedFrom);
        BigDecimal toRate = ratesCache.get(normalizedTo);

        if (isInvalidRate(fromRate) || isInvalidRate(toRate)) {
            updateRates();
            fromRate = ratesCache.get(normalizedFrom);
            toRate = ratesCache.get(normalizedTo);
        }

        if (isInvalidRate(fromRate)) {
            throw new BusinessValidationException("Не найден курс для валюты: " + fromCurrency);
        }
        if (isInvalidRate(toRate)) {
            throw new BusinessValidationException("Не найден курс для валюты: " + toCurrency);
        }

        BigDecimal amountInByn = amount.multiply(fromRate);
        return amountInByn.divide(toRate, 2, RoundingMode.HALF_UP);
    }

    private boolean isInvalidRate(BigDecimal rate) {
        return rate == null || rate.compareTo(BigDecimal.ZERO) <= 0;
    }

    private void applyFallbackDefaults() {
        ratesCache.putIfAbsent("BYN", BigDecimal.ONE);
        ratesCache.putIfAbsent("USD", new BigDecimal("3.250000"));
        ratesCache.putIfAbsent("EUR", new BigDecimal("3.550000"));
        ratesCache.putIfAbsent("RUB", new BigDecimal("0.035000"));
        ratesCache.putIfAbsent("PLN", new BigDecimal("0.820000"));
        ratesCache.putIfAbsent("GBP", new BigDecimal("4.150000"));
        ratesCache.putIfAbsent("CNY", new BigDecimal("0.450000"));
        ratesCache.putIfAbsent("CHF", new BigDecimal("3.700000"));
        ratesCache.putIfAbsent("KZT", new BigDecimal("0.006500"));
    }
}
