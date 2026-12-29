package com.flowly.api.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;

@Configuration
public class RestClientConfig {

    @Bean
    @Primary
    public RestClient restClient(
            @Value("${app.rest-client.connect-timeout:3s}") Duration connectTimeout,
            @Value("${app.rest-client.read-timeout:5s}") Duration readTimeout
    ) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(connectTimeout);
        requestFactory.setReadTimeout(readTimeout);

        return RestClient.builder()
                .requestFactory(requestFactory)
                .build();
    }

    @Bean("statementParserRestClient")
    public RestClient statementParserRestClient(
            @Value("${app.statement-parser.base-url:http://localhost:8001}") String baseUrl,
            @Value("${app.statement-parser.connect-timeout:5s}") Duration connectTimeout,
            @Value("${app.statement-parser.read-timeout:120s}") Duration readTimeout
    ) {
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

    @Bean("currencyServiceRestClient")
    public RestClient currencyServiceRestClient(
            @Value("${app.currency-service.base-url:http://localhost:8005}") String baseUrl,
            @Value("${app.currency-service.connect-timeout:3s}") Duration connectTimeout,
            @Value("${app.currency-service.read-timeout:5s}") Duration readTimeout
    ) {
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

    @Bean("mediaServiceRestClient")
    public RestClient mediaServiceRestClient(
            @Value("${app.media-service.base-url:http://localhost:8007}") String baseUrl,
            @Value("${app.media-service.connect-timeout:5s}") Duration connectTimeout,
            @Value("${app.media-service.read-timeout:15s}") Duration readTimeout
    ) {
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
