package com.flowly.auth.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

@Configuration
public class RestClientConfig {

    @Bean("keycloakRestClient")
    public RestClient keycloakRestClient(KeycloakProperties props) {
        return buildRestClient(props.serverUrl(), props.connectTimeout(), props.readTimeout());
    }

    @Bean("coreServiceRestClient")
    public RestClient coreServiceRestClient(DownstreamProperties props) {
        return buildRestClient(props.coreServiceUrl(), props.connectTimeout(), props.readTimeout());
    }

    @Bean("analyticsServiceRestClient")
    public RestClient analyticsServiceRestClient(DownstreamProperties props) {
        return buildRestClient(props.analyticsServiceUrl(), props.connectTimeout(), props.readTimeout());
    }

    @Bean("currencyServiceRestClient")
    public RestClient currencyServiceRestClient(DownstreamProperties props) {
        return buildRestClient(props.currencyServiceUrl(), props.connectTimeout(), props.readTimeout());
    }

    @Bean("mediaServiceRestClient")
    public RestClient mediaServiceRestClient(DownstreamProperties props) {
        return buildRestClient(props.mediaServiceUrl(), props.connectTimeout(), props.readTimeout());
    }

    private RestClient buildRestClient(String baseUrl, Duration connectTimeout, Duration readTimeout) {
        HttpClient httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(connectTimeout)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(readTimeout);

        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }
}

