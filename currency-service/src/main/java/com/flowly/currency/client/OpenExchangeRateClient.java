package com.flowly.currency.client;

import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.OpenErApiResponse;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.Map;

@Component
public class OpenExchangeRateClient {

    private final RestClient restClient;
    private final RatesProperties props;

    public OpenExchangeRateClient(
            @Qualifier("ratesRestClient") RestClient restClient,
            RatesProperties props
    ) {
        this.restClient = restClient;
        this.props = props;
    }

    public Map<String, BigDecimal> fetchUsdBaseRates() {
        OpenErApiResponse response = restClient.get()
                .uri(props.openErApiUrl())
                .retrieve()
                .body(OpenErApiResponse.class);
        if (response == null || response.rates() == null) {
            return Map.of();
        }
        return response.rates();
    }
}

