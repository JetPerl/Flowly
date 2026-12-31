package com.flowly.currency.service.impl;

import com.flowly.currency.client.NbrbRateClient;
import com.flowly.currency.client.OpenExchangeRateClient;
import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.NbrbRateDto;
import com.flowly.currency.model.entity.Currency;
import com.flowly.currency.model.entity.ExchangeRate;
import com.flowly.currency.repository.CurrencyRepository;
import com.flowly.currency.repository.ExchangeRateHistoryRepository;
import com.flowly.currency.repository.ExchangeRateRepository;
import com.flowly.currency.service.RateService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты синхронизации курсов валют (RateSyncServiceImpl)")
class RateSyncServiceImplTest {

    @Mock
    private NbrbRateClient nbrbRateClient;
    @Mock
    private OpenExchangeRateClient openExchangeRateClient;
    @Mock
    private CurrencyRepository currencyRepository;
    @Mock
    private ExchangeRateRepository exchangeRateRepository;
    @Mock
    private ExchangeRateHistoryRepository exchangeRateHistoryRepository;
    @Mock
    private RateService rateService;

    private RateSyncServiceImpl syncService;

    @BeforeEach
    void setUp() {
        RatesProperties props = new RatesProperties(
                "BYN", false, 1_200_000L, 1_200_000L,
                "http://nbrb/daily", "http://nbrb/monthly", "http://nbrb/dynamics", "http://open-er",
                Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        syncService = new RateSyncServiceImpl(
                nbrbRateClient,
                openExchangeRateClient,
                currencyRepository,
                exchangeRateRepository,
                exchangeRateHistoryRepository,
                rateService,
                props
        );
    }

    private Currency active(String code) {
        return Currency.builder().code(code).nameRu(code).symbol(code).isActive(true).build();
    }

    @Test
    @DisplayName("Соблюдает приоритет NBRB_DAILY > NBRB_MONTHLY > OPEN_ER_API > FIXED_PEG (HRK) и пишет историю")
    void syncRates_respectsProviderPriorityAndPersistsHistory() {
        when(currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc())
                .thenReturn(List.of(active("BYN"), active("USD"), active("EUR"), active("GEL"), active("AED"), active("HRK")));

        when(nbrbRateClient.fetchDailyRates()).thenReturn(List.of(
                new NbrbRateDto(431, "2026-12-29T00:00:00", "USD", 1, new BigDecimal("3.2000")),
                new NbrbRateDto(451, "2026-12-29T00:00:00", "EUR", 1, new BigDecimal("3.76725"))
        ));
        when(nbrbRateClient.fetchMonthlyRates()).thenReturn(List.of(
                // USD не должен перезаписаться более низким приоритетом
                new NbrbRateDto(431, "2026-12-01T00:00:00", "USD", 1, new BigDecimal("9.9999")),
                new NbrbRateDto(500, "2026-12-01T00:00:00", "GEL", 10, new BigDecimal("12.0000"))
        ));
        when(openExchangeRateClient.fetchUsdBaseRates()).thenReturn(Map.of(
                "USD", BigDecimal.ONE,
                "GEL", new BigDecimal("99.0"),
                "AED", new BigDecimal("3.2000")
        ));
        when(exchangeRateRepository.findById(any())).thenReturn(Optional.empty());

        syncService.syncRates();

        ArgumentCaptor<ExchangeRate> rateCaptor = ArgumentCaptor.forClass(ExchangeRate.class);
        verify(exchangeRateRepository, atLeastOnce()).save(rateCaptor.capture());
        Map<String, ExchangeRate> savedByCode = new java.util.HashMap<>();
        for (ExchangeRate r : rateCaptor.getAllValues()) {
            savedByCode.put(r.getCurrencyCode(), r);
        }

        assertEquals(new BigDecimal("1.00000000"), savedByCode.get("BYN").getRateToBase());
        assertEquals("BASE", savedByCode.get("BYN").getSource());

        assertEquals(new BigDecimal("3.20000000"), savedByCode.get("USD").getRateToBase());
        assertEquals("NBRB_DAILY", savedByCode.get("USD").getSource());
        assertEquals(LocalDate.of(2026, 12, 29), savedByCode.get("USD").getEffectiveDate());

        assertEquals(new BigDecimal("1.20000000"), savedByCode.get("GEL").getRateToBase());
        assertEquals("NBRB_MONTHLY", savedByCode.get("GEL").getSource());

        // usdToByn / aedPerUsd = 3.20 / 3.20 = 1.00
        assertEquals(new BigDecimal("1.00000000"), savedByCode.get("AED").getRateToBase());
        assertEquals("OPEN_ER_API", savedByCode.get("AED").getSource());

        // EUR / 7.53450 = 3.76725 / 7.53450 = 0.50
        assertEquals(new BigDecimal("0.50000000"), savedByCode.get("HRK").getRateToBase());
        assertEquals("FIXED_PEG", savedByCode.get("HRK").getSource());

        verify(exchangeRateHistoryRepository).upsertDailyRate(
                eq("USD"), eq("BYN"), eq(new BigDecimal("3.20000000")),
                eq("NBRB_DAILY"), eq(LocalDate.of(2026, 12, 29))
        );
        verify(rateService).refreshCache(any(), any());
    }

    @Test
    @DisplayName("При падении НБРБ продолжает загрузку из OpenER-API")
    void syncRates_survivesNbrbFailure() {
        when(currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc())
                .thenReturn(List.of(active("BYN"), active("USD"), active("AED")));
        when(nbrbRateClient.fetchDailyRates()).thenThrow(new RuntimeException("NBRB down"));
        when(nbrbRateClient.fetchMonthlyRates()).thenThrow(new RuntimeException("NBRB monthly down"));
        when(openExchangeRateClient.fetchUsdBaseRates()).thenReturn(Map.of(
                "BYN", new BigDecimal("3.20"),
                "USD", BigDecimal.ONE,
                "AED", new BigDecimal("3.6725")
        ));
        when(exchangeRateRepository.findById(any())).thenReturn(Optional.empty());

        syncService.syncRates();

        ArgumentCaptor<Map<String, BigDecimal>> cacheCaptor = ArgumentCaptor.forClass(Map.class);
        verify(rateService).refreshCache(cacheCaptor.capture(), any());
        assertTrue(cacheCaptor.getValue().containsKey("USD"));
        assertTrue(cacheCaptor.getValue().containsKey("AED"));
    }

    @Test
    @DisplayName("При падении всех провайдеров не перезаписывает кэш и БД")
    void syncRates_doesNotOverwriteWhenAllProvidersFail() {
        when(currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc())
                .thenReturn(List.of(active("BYN"), active("USD")));
        when(nbrbRateClient.fetchDailyRates()).thenThrow(new RuntimeException("down"));
        when(nbrbRateClient.fetchMonthlyRates()).thenThrow(new RuntimeException("down"));
        when(openExchangeRateClient.fetchUsdBaseRates()).thenThrow(new RuntimeException("down"));

        syncService.syncRates();

        verify(exchangeRateRepository, never()).save(any());
        verify(exchangeRateHistoryRepository, never()).upsertDailyRate(any(), any(), any(), any(), any());
        verify(rateService, never()).refreshCache(any(), any());
    }
}

