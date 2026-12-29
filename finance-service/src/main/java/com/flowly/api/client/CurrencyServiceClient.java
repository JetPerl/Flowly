package com.flowly.api.client;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/**
 * M2M-клиент для получения актуальных курсов валют из выделенного сервиса {@code currency-service}.
 */
@Component
@Slf4j
public class CurrencyServiceClient {

    private final RestClient restClient;
    private final KeycloakServiceAccountTokenProvider tokenProvider;
    private final boolean authEnabled;

    public CurrencyServiceClient(
            @Qualifier("currencyServiceRestClient") RestClient restClient,
            KeycloakServiceAccountTokenProvider tokenProvider,
            @Value("${app.currency-service.auth-enabled:true}") boolean authEnabled
    ) {
        this.restClient = restClient;
        this.tokenProvider = tokenProvider;
        this.authEnabled = authEnabled;
    }

    public InternalRatesResponse fetchRates() {
        return executeFetchRates(true);
    }

    private InternalRatesResponse executeFetchRates(boolean allowAuthRetry) {
        RestClient.RequestHeadersSpec<?> spec = restClient.get()
                .uri("/internal/v1/rates");

        if (authEnabled) {
            String token = tokenProvider.getAccessToken();
            spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        }

        try {
            InternalRatesResponse body = spec.retrieve().body(InternalRatesResponse.class);
            if (body == null || body.rates() == null) {
                return new InternalRatesResponse("BYN", null, Map.of());
            }
            return body;
        } catch (RestClientResponseException ex) {
            if (authEnabled && allowAuthRetry && ex.getStatusCode().value() == HttpStatus.UNAUTHORIZED.value()) {
                log.info("currency-service вернул 401; обновляем M2M токен и повторяем запрос /internal/v1/rates");
                tokenProvider.invalidate();
                return executeFetchRates(false);
            }
            throw ex;
        }
    }

    public record InternalRatesResponse(
            String baseCurrency,
            Instant updatedAt,
            Map<String, BigDecimal> rates
    ) {
    }
}

