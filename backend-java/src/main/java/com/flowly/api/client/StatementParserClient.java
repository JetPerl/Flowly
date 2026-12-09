package com.flowly.api.client;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowly.api.exception.StatementParserException;
import com.flowly.api.model.dto.ParserCategoryInput;
import com.flowly.api.model.response.parser.ParserStatementResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

@Component
@Slf4j
public class StatementParserClient {

    private static final String GENERIC_UNAVAILABLE_MESSAGE =
            "Не удалось обработать выписку прямо сейчас. Попробуйте ещё раз чуть позже.";
    private static final String GENERIC_INVALID_FILE_MESSAGE =
            "Не удалось прочитать файл выписки. Проверьте формат файла (PDF, CSV, PNG или JPG) и попробуйте снова.";

    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final String defaultMode;
    private final String defaultPromptStrategy;

    public StatementParserClient(
            @Qualifier("statementParserRestClient") RestClient restClient,
            ObjectMapper objectMapper,
            @Value("${app.statement-parser.default-mode:hybrid}") String defaultMode,
            @Value("${app.statement-parser.default-prompt-strategy:zero_shot}") String defaultPromptStrategy
    ) {
        this.restClient = restClient;
        this.objectMapper = objectMapper;
        this.defaultMode = defaultMode;
        this.defaultPromptStrategy = defaultPromptStrategy;
    }

    public ParserStatementResponse parseStatement(
            MultipartFile file,
            String accountCurrency,
            List<ParserCategoryInput> categories
    ) {
        byte[] fileBytes;
        try {
            fileBytes = file.getBytes();
        } catch (IOException ex) {
            throw new IllegalArgumentException("Не удалось прочитать загруженный файл выписки");
        }

        String originalFilename = (file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank())
                ? file.getOriginalFilename()
                : "statement.pdf";

        ByteArrayResource fileResource = new ByteArrayResource(fileBytes) {
            @Override
            public String getFilename() {
                return originalFilename;
            }
        };

        String categoriesJson;
        try {
            categoriesJson = objectMapper.writeValueAsString(categories);
        } catch (JsonProcessingException ex) {
            log.error("Failed to serialize categories for statement parser", ex);
            throw new StatementParserException(HttpStatus.INTERNAL_SERVER_ERROR, GENERIC_UNAVAILABLE_MESSAGE, ex);
        }

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", fileResource);
        body.add("account_currency", accountCurrency);
        body.add("categories_json", categoriesJson);
        body.add("mode", defaultMode);
        body.add("prompt_strategy", defaultPromptStrategy);

        try {
            ParserStatementResponse response = restClient.post()
                    .uri("/api/v1/parse/statement")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(body)
                    .retrieve()
                    .body(ParserStatementResponse.class);

            if (response == null) {
                log.error("Statement parser returned empty response body for file={}", originalFilename);
                throw new StatementParserException(HttpStatus.BAD_GATEWAY, GENERIC_UNAVAILABLE_MESSAGE);
            }
            return response;
        } catch (RestClientResponseException ex) {
            String responseBody = ex.getResponseBodyAsString();
            log.warn("Statement parser HTTP error: status={}, file={}, body={}", ex.getStatusCode(), originalFilename, responseBody);
            if (ex.getStatusCode().value() == HttpStatus.PAYLOAD_TOO_LARGE.value()) {
                throw new IllegalArgumentException("Файл выписки слишком большой. Максимальный размер — 20 МБ.");
            }
            if (ex.getStatusCode().is4xxClientError()) {
                String detail = extractSafeUserDetail(responseBody);
                throw new IllegalArgumentException(detail != null ? detail : GENERIC_INVALID_FILE_MESSAGE);
            }
            throw new StatementParserException(HttpStatus.BAD_GATEWAY, GENERIC_UNAVAILABLE_MESSAGE, ex);
        } catch (RestClientException ex) {
            log.error("Failed to reach statement parser for file={}", originalFilename, ex);
            throw new StatementParserException(HttpStatus.BAD_GATEWAY, GENERIC_UNAVAILABLE_MESSAGE, ex);
        }
    }

    private String extractSafeUserDetail(String responseBody) {
        if (responseBody == null || responseBody.isBlank()) {
            return null;
        }
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            JsonNode detail = root.get("detail");
            if (detail == null || !detail.isTextual()) {
                return null;
            }
            String text = detail.asText().trim();
            if (text.isEmpty() || text.length() > 180) {
                return null;
            }
            String low = text.toLowerCase();
            if (low.contains("exception") || low.contains("traceback") || low.contains("categories_json")
                    || low.contains("validationerror") || low.contains("503") || low.contains("429")) {
                return null;
            }
            return text;
        } catch (JsonProcessingException ignored) {
            return null;
        }
    }
}
