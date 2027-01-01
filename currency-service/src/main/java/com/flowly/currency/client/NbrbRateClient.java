package com.flowly.currency.client;

import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.NbrbRateDto;
import com.flowly.currency.model.dto.NbrbRateDynamicDto;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.LocalDate;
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

    public List<NbrbRateDynamicDto> fetchDynamics(int curId, LocalDate startDate, LocalDate endDate) {
        String baseUrl = props.nbrbDynamicsUrl().endsWith("/")
                ? props.nbrbDynamicsUrl().substring(0, props.nbrbDynamicsUrl().length() - 1)
                : props.nbrbDynamicsUrl();
        String url = baseUrl + "/" + curId + "?startdate=" + startDate + "&enddate=" + endDate;
        List<NbrbRateDynamicDto> body = restClient.get()
                .uri(url)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        return body != null ? body : List.of();
    }

    private List<NbrbRateDto> fetchRates(String url) {
        List<NbrbRateDto> body = restClient.get()
                .uri(url)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
        return body != null ? body : List.of();
    }
}

