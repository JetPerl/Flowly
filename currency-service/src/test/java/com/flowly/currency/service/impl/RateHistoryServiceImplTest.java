package com.flowly.currency.service.impl;

import com.flowly.currency.client.NbrbRateClient;
import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.NbrbRateDto;
import com.flowly.currency.model.dto.NbrbRateDynamicDto;
import com.flowly.currency.model.entity.ExchangeRateHistory;
import com.flowly.currency.model.response.RateHistoryResponse;
import com.flowly.currency.repository.ExchangeRateHistoryRepository;
import com.flowly.currency.service.RateService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты истории курсов валют (RateHistoryServiceImpl)")
class RateHistoryServiceImplTest {

    @Mock
    private NbrbRateClient nbrbRateClient;
    @Mock
    private ExchangeRateHistoryRepository exchangeRateHistoryRepository;
    @Mock
    private RateService rateService;

    private RateHistoryServiceImpl service;

    @BeforeEach
    void setUp() {
        RatesProperties props = new RatesProperties(
                "BYN", false, 1_200_000L, 1_200_000L,
                "http://nbrb/daily", "http://nbrb/monthly", "http://nbrb/dynamics", "http://open-er",
                Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        service = new RateHistoryServiceImpl(
                nbrbRateClient,
                exchangeRateHistoryRepository,
                rateService,
                props
        );
    }

    @Test
    @DisplayName("Одинаковые валюты возвращают константный ряд 1.0 за выбранный период")
    void sameCurrency_returnsConstantOneSeries() {
        RateHistoryResponse response = service.getRateHistory("byn", "BYN", "1w");

        assertEquals("BYN", response.from());
        assertEquals("BYN", response.to());
        assertEquals("1w", response.period());
        assertEquals(8, response.points().size());
        assertEquals(1.0, response.currentRate());
        assertEquals(0.0, response.changeAbsolute());
        assertEquals(0.0, response.changePercent());
    }

    @Test
    @DisplayName("При нехватке точек в БД догружает динамику НБРБ и сохраняет в exchange_rate_history")
    void sparseHistory_backfillsFromNbrbAndPersists() {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate start = today.minusDays(7);

        when(rateService.getRatesDecimalMap()).thenReturn(Map.of(
                "BYN", BigDecimal.ONE,
                "USD", new BigDecimal("3.20000000")
        ));
        when(exchangeRateHistoryRepository.findByCurrencyCodeAndEffectiveDateBetweenOrderByEffectiveDateAsc(
                eq("USD"), eq(start), eq(today)
        )).thenReturn(List.of());
        when(nbrbRateClient.fetchDailyRates()).thenReturn(List.of(
                new NbrbRateDto(431, today.toString(), "USD", 1, new BigDecimal("3.2000"))
        ));
        when(nbrbRateClient.fetchMonthlyRates()).thenReturn(List.of());
        when(nbrbRateClient.fetchDynamics(eq(431), eq(start), eq(today))).thenReturn(List.of(
                new NbrbRateDynamicDto(431, start.toString() + "T00:00:00", new BigDecimal("3.0000")),
                new NbrbRateDynamicDto(431, start.plusDays(3).toString() + "T00:00:00", new BigDecimal("3.1000"))
        ));

        RateHistoryResponse response = service.getRateHistory("USD", "BYN", "1w");

        assertEquals("USD", response.from());
        assertEquals("BYN", response.to());
        assertFalse(response.points().isEmpty());
        assertEquals(8, response.points().size());
        assertEquals(3.0, response.startRate(), 0.0001);
        assertEquals(3.2, response.currentRate(), 0.0001);
        assertEquals(3.0, response.minRate(), 0.0001);
        assertEquals(3.2, response.maxRate(), 0.0001);
        assertEquals(0.2, response.changeAbsolute(), 0.0001);
        verify(exchangeRateHistoryRepository, atLeastOnce()).upsertDailyRate(
                eq("USD"), eq("BYN"), any(BigDecimal.class), eq("NBRB_DYNAMICS"), any(LocalDate.class)
        );
    }

    @Test
    @DisplayName("Рассчитывает кросс-курс между двумя небазовыми валютами из БД с учетом curScale")
    void crossRate_computesRatioAccurately() {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate start = today.minusDays(7);

        List<ExchangeRateHistory> eurRows = List.of(
                historyRow("EUR", start, "3.50"),
                historyRow("EUR", start.plusDays(1), "3.52"),
                historyRow("EUR", start.plusDays(2), "3.54"),
                historyRow("EUR", start.plusDays(3), "3.56"),
                historyRow("EUR", start.plusDays(4), "3.60")
        );
        List<ExchangeRateHistory> usdRows = List.of(
                historyRow("USD", start, "3.20"),
                historyRow("USD", start.plusDays(1), "3.20"),
                historyRow("USD", start.plusDays(2), "3.20"),
                historyRow("USD", start.plusDays(3), "3.20"),
                historyRow("USD", start.plusDays(4), "3.20")
        );

        when(rateService.getRatesDecimalMap()).thenReturn(Map.of(
                "BYN", BigDecimal.ONE,
                "EUR", new BigDecimal("3.60"),
                "USD", new BigDecimal("3.20")
        ));
        when(exchangeRateHistoryRepository.findByCurrencyCodeAndEffectiveDateBetweenOrderByEffectiveDateAsc(
                eq("EUR"), eq(start), eq(today)
        )).thenReturn(eurRows);
        when(exchangeRateHistoryRepository.findByCurrencyCodeAndEffectiveDateBetweenOrderByEffectiveDateAsc(
                eq("USD"), eq(start), eq(today)
        )).thenReturn(usdRows);

        RateHistoryResponse response = service.getRateHistory("EUR", "USD", "1w");

        assertEquals(8, response.points().size());
        assertEquals(3.50 / 3.20, response.startRate(), 0.0001);
        assertEquals(3.60 / 3.20, response.currentRate(), 0.0001);
    }

    private ExchangeRateHistory historyRow(String code, LocalDate date, String rate) {
        return ExchangeRateHistory.builder()
                .currencyCode(code)
                .baseCurrency("BYN")
                .rateToBase(new BigDecimal(rate))
                .effectiveDate(date)
                .source("NBRB_DAILY")
                .build();
    }
}

