package com.flowly.api.service.impl;

import com.flowly.api.client.CurrencyServiceClient;
import com.flowly.api.exception.BusinessValidationException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты локального кэша курсов валют в finance-service (RateServiceImpl)")
class RateServiceImplTest {

    @Mock
    private CurrencyServiceClient currencyServiceClient;

    @InjectMocks
    private RateServiceImpl rateService;

    @Test
    @DisplayName("Обновляет кэш из currency-service и корректно конвертирует кросс-курсы")
    void convert_usesRatesFromCurrencyService() {
        when(currencyServiceClient.fetchRates()).thenReturn(new CurrencyServiceClient.InternalRatesResponse(
                "BYN",
                Instant.now(),
                Map.of(
                        "BYN", BigDecimal.ONE,
                        "USD", new BigDecimal("3.20"),
                        "PLN", new BigDecimal("0.80")
                )
        ));

        rateService.updateRates();
        BigDecimal converted = rateService.convert(new BigDecimal("100"), "PLN", "USD");

        assertEquals(new BigDecimal("25.00"), converted);
    }

    @Test
    @DisplayName("Делает on-demand refresh при отсутствии валюты в кэше")
    void convert_refreshesOnCacheMiss() {
        when(currencyServiceClient.fetchRates())
                .thenReturn(new CurrencyServiceClient.InternalRatesResponse(
                        "BYN", Instant.now(), Map.of("BYN", BigDecimal.ONE, "USD", new BigDecimal("3.20"))
                ))
                .thenReturn(new CurrencyServiceClient.InternalRatesResponse(
                        "BYN", Instant.now(), Map.of("BYN", BigDecimal.ONE, "USD", new BigDecimal("3.20"), "GEL", new BigDecimal("1.20"))
                ));

        rateService.updateRates();
        BigDecimal converted = rateService.convert(new BigDecimal("32"), "GEL", "USD");

        assertEquals(new BigDecimal("12.00"), converted);
        verify(currencyServiceClient, times(2)).fetchRates();
    }

    @Test
    @DisplayName("При ошибке currency-service использует fallback-курсы и не падает")
    void updateRates_usesFallbackOnFailure() {
        when(currencyServiceClient.fetchRates()).thenThrow(new RuntimeException("connection refused"));

        rateService.updateRates();

        assertEquals(3.25, rateService.getCachedRates().get("USD"));
        assertThrows(BusinessValidationException.class, () -> rateService.convert(BigDecimal.TEN, "ZZZ", "USD"));
    }
}

