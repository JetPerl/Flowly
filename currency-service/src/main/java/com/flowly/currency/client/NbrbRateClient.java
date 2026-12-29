package com.flowly.currency.client;

import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.NbrbRateDto;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.List;

@Component
public class NbrbRateClient {

    private final RestClient restClient;
    private final RatesProperties props;

    public NbrbRateClient(
            @Qualifier("ratesRestClient") RestClient restClient,
            RatesProperties props
    ) {
        this.restClient = restClient;
        this.props = props;
    }

    public List<NbrbRateDto> fetchDailyRates() {
        return fetchRates(props.nbrbDailyUrl());
    }

    public List<NbrbRateDto> fetchMonthlyRates() {
        return fetchRates(props.nbrbMonthlyUrl());
    }

    private List<NbrbRateDto> fetchRates(String url) {
        List<NbrbRateDto> body = restClient.get()
                .uri(url)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        return body != null ? body : List.of();
    }
}

