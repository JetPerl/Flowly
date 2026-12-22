package com.flowly.api.client;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowly.api.model.response.parser.ParserStatementResponse;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class StatementParserClientTest {

    private static final String PARSE_OK_JSON = """
            {
              "bankName": "Test Bank",
              "currency": "EUR",
              "operations": []
            }
            """;

    @Test
    void tokenProviderCachesAndRefreshesAfterInvalidate() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

        server.expect(requestTo("http://keycloak:8080/realms/flowly/protocol/openid-connect/token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_FORM_URLENCODED))
                .andRespond(withSuccess("{\"access_token\":\"tok-1\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        server.expect(requestTo("http://keycloak:8080/realms/flowly/protocol/openid-connect/token"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{\"access_token\":\"tok-2\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        KeycloakServiceAccountTokenProvider provider = new KeycloakServiceAccountTokenProvider(
                builder.build(),
                "http://keycloak:8080",
                "flowly",
                "flowly-backend",
                "secret"
        );

        assertEquals("tok-1", provider.getAccessToken());
        assertEquals("tok-1", provider.getAccessToken());
        provider.invalidate();
        assertEquals("tok-2", provider.getAccessToken());

        server.verify();
    }

    @Test
    void clientSendsBearerTokenAndRetriesOnceOn401() {
        RestClient.Builder kcBuilder = RestClient.builder();
        MockRestServiceServer kcServer = MockRestServiceServer.bindTo(kcBuilder).build();
        kcServer.expect(requestTo("http://keycloak:8080/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"stale-token\",\"expires_in\":300}", MediaType.APPLICATION_JSON));
        kcServer.expect(requestTo("http://keycloak:8080/realms/flowly/protocol/openid-connect/token"))
                .andRespond(withSuccess("{\"access_token\":\"fresh-token\",\"expires_in\":300}", MediaType.APPLICATION_JSON));

        KeycloakServiceAccountTokenProvider tokenProvider = new KeycloakServiceAccountTokenProvider(
                kcBuilder.build(), "http://keycloak:8080", "flowly", "flowly-backend", "secret"
        );

        RestClient.Builder parserBuilder = RestClient.builder().baseUrl("http://parser:8001");
        MockRestServiceServer parserServer = MockRestServiceServer.bindTo(parserBuilder).build();
        parserServer.expect(requestTo("http://parser:8001/api/v1/parse/statement"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer stale-token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));
        parserServer.expect(requestTo("http://parser:8001/api/v1/parse/statement"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer fresh-token"))
                .andRespond(withSuccess(PARSE_OK_JSON, MediaType.APPLICATION_JSON));

        StatementParserClient client = new StatementParserClient(
                parserBuilder.build(),
                new ObjectMapper(),
                tokenProvider,
                "hybrid",
                "zero_shot",
                true
        );

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "statement.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "PK-mock".getBytes(StandardCharsets.UTF_8)
        );

        ParserStatementResponse resp = client.parseStatement(file, "EUR", List.of());
        assertNotNull(resp);
        assertEquals("Test Bank", resp.bankName());
        assertEquals("EUR", resp.currency());

        kcServer.verify();
        parserServer.verify();
    }

    @Test
    void clientOmitsAuthorizationHeaderWhenAuthDisabled() {
        RestClient.Builder parserBuilder = RestClient.builder().baseUrl("http://parser:8001");
        MockRestServiceServer parserServer = MockRestServiceServer.bindTo(parserBuilder).build();
        parserServer.expect(requestTo("http://parser:8001/api/v1/parse/statement"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess(PARSE_OK_JSON, MediaType.APPLICATION_JSON));

        StatementParserClient client = new StatementParserClient(
                parserBuilder.build(),
                new ObjectMapper(),
                null,
                "hybrid",
                "zero_shot",
                false
        );

        MockMultipartFile file = new MockMultipartFile(
                "file", "statement.csv", "text/csv", "Date,Amount\n2026-01-01,-10\n".getBytes(StandardCharsets.UTF_8)
        );

        ParserStatementResponse resp = client.parseStatement(file, "EUR", List.of());
        assertNotNull(resp);
        assertEquals("EUR", resp.currency());

        parserServer.verify();
    }
}

