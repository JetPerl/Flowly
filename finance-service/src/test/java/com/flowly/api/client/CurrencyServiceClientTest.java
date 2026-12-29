package com.flowly.api.client;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@DisplayName("Тесты M2M клиента currency-service (CurrencyServiceClient)")
class CurrencyServiceClientTest {

    private static final String KC_BASE = "http://keycloak:8080";
    private static final String CURRENCY_BASE = "http://currency-service:8005";

    private MockRestServiceServer kcServer;
    private MockRestServiceServer currencyServer;
    private CurrencyServiceClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder kcBuilder = RestClient.builder();
        kcServer = MockRestServiceServer.bindTo(kcBuilder).build();

        RestClient.Builder currencyBuilder = RestClient.builder().baseUrl(CURRENCY_BASE);
        currencyServer = MockRestServiceServer.bindTo(currencyBuilder).build();

        KeycloakServiceAccountTokenProvider tokenProvider = new KeycloakServiceAccountTokenProvider(
                kcBuilder.build(), KC_BASE, "flowly", "flowly-backend", "secret"
        );
        client = new CurrencyServiceClient(currencyBuilder.build(), tokenProvider, true);
    }

    @Test
    @DisplayName("fetchRates отправляет M2M Bearer токен и повторяет запрос при 401")
    void fetchRates_retriesOn401() {
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"old-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        kcServer.expect(requestTo(KC_BASE + "/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"new-tok\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        currencyServer.expect(requestTo(CURRENCY_BASE + "/internal/v1/rates"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer old-tok"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        currencyServer.expect(requestTo(CURRENCY_BASE + "/internal/v1/rates"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer new-tok"))
                .andRespond(withSuccess(
                        "{\"baseCurrency\":\"BYN\",\"rates\":{\"BYN\":1,\"USD\":3.25}}",
                        MediaType.APPLICATION_JSON
                ));

        CurrencyServiceClient.InternalRatesResponse response = client.fetchRates();

        assertEquals("BYN", response.baseCurrency());
        assertEquals(new BigDecimal("3.25"), response.rates().get("USD"));
        kcServer.verify();
        currencyServer.verify();
    }
}

