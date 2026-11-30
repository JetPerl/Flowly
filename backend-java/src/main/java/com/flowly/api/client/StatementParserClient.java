package com.flowly.api.client;

import com.fasterxml.jackson.core.JsonProcessingException;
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
            throw new StatementParserException(HttpStatus.INTERNAL_SERVER_ERROR, "Ошибка сериализации категорий для парсера", ex);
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
                throw new StatementParserException(HttpStatus.BAD_GATEWAY, "Сервис разбора выписок вернул пустой ответ");
            }
            return response;
        } catch (RestClientResponseException ex) {
            log.warn("Ошибка ответа от statement-parser: status={}, body={}", ex.getStatusCode(), ex.getResponseBodyAsString());
            if (ex.getStatusCode().is4xxClientError()) {
                throw new IllegalArgumentException("Некорректный файл выписки или неподдерживаемый формат");
            }
            throw new StatementParserException(HttpStatus.BAD_GATEWAY, "Сервис разбора выписок временно недоступен", ex);
        } catch (RestClientException ex) {
            log.error("Не удалось подключиться к statement-parser", ex);
            throw new StatementParserException(HttpStatus.BAD_GATEWAY, "Не удалось связаться с сервисом разбора выписок", ex);
        }
    }
}
