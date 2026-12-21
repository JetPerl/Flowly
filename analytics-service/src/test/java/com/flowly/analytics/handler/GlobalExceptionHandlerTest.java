package com.flowly.analytics.handler;

import com.flowly.analytics.exception.BusinessValidationException;
import com.flowly.analytics.exception.InvalidPeriodException;
import com.flowly.analytics.exception.MissingExchangeRateException;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Valid;
import jakarta.validation.Validation;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.UnsupportedTemporalTypeException;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = GlobalExceptionHandlerTest.StubController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import({
        GlobalExceptionHandler.class,
        GlobalExceptionHandlerTest.StubController.class
})
@DisplayName("Глобальная обработка ошибок (GlobalExceptionHandler)")
class GlobalExceptionHandlerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    @DisplayName("InvalidPeriodException -> 400 Bad Request")
    void shouldReturn400OnInvalidPeriod() throws Exception {
        mockMvc.perform(get("/test/invalid-period"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.type").value("Bad Request"))
                .andExpect(jsonPath("$.message").value("from > to"));
    }

    @Test
    @DisplayName("MissingExchangeRateException -> 422 Unprocessable Content")
    void shouldReturn422OnMissingRate() throws Exception {
        mockMvc.perform(get("/test/missing-rate"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.status").value(422))
                .andExpect(jsonPath("$.message").value("Нет курса для CHF"));
    }

    @Test
    @DisplayName("BusinessValidationException -> 422 Unprocessable Content")
    void shouldReturn422OnBusinessValidation() throws Exception {
        mockMvc.perform(get("/test/business-error"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.status").value(422))
                .andExpect(jsonPath("$.message").value("Некорректная операция"));
    }

    @Test
    @DisplayName("ZoneRulesException -> 400 Bad Request")
    void shouldReturn400OnInvalidTimezone() throws Exception {
        mockMvc.perform(get("/test/invalid-zone"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Некорректная дата или часовой пояс"));
    }

    @Test
    @DisplayName("MethodArgumentNotValidException -> 400 и отсортированный список полей")
    void shouldReturn400WithSortedFieldErrors() throws Exception {
        mockMvc.perform(post("/test/validate-body")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "second": "", "first": "" }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value(
                        "Поле 'first': first обязателен; Поле 'second': second обязателен"
                ));
    }
    @Test
    @DisplayName("HandlerMethodValidationException -> 400 с именем параметра")
    void shouldReturn400WithParameterName() throws Exception {
        mockMvc.perform(get("/test/validate-param/ "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message", containsString("userId")));
    }
    @Test
    @DisplayName("Битый JSON -> 400 Bad Request")
    void shouldReturn400OnMalformedJson() throws Exception {
        mockMvc.perform(post("/test/validate-body")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{ broken json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }
    @Test
    @DisplayName("Непредвиденная ошибка -> 500 без утечки деталей исключения")
    void shouldReturn500WithoutLeakingInternalMessage() throws Exception {
        mockMvc.perform(get("/test/unexpected"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.message", not(containsString("secret-db-error"))));
    }

    @Test
    @DisplayName("Неподдерживаемый HTTP-метод -> 405 Method Not Allowed")
    void shouldReturn405OnMethodNotAllowed() throws Exception {
        mockMvc.perform(get("/test/validate-body"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.status").value(405))
                .andExpect(jsonPath("$.type").value("Method Not Allowed"))
                .andExpect(jsonPath("$.message", containsString("GET")));
    }

    @Test
    @DisplayName("Неподдерживаемый Content-Type -> 415 Unsupported Media Type")
    void shouldReturn415OnUnsupportedMediaType() throws Exception {
        mockMvc.perform(post("/test/validate-body")
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("plain text"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.status").value(415))
                .andExpect(jsonPath("$.type").value("Unsupported Media Type"));
    }

    @Test
    @DisplayName("InvalidPeriodException с пустым сообщением использует fallback-сообщение")
    void shouldUseFallbackMessageWhenExceptionMessageIsBlank() throws Exception {
        mockMvc.perform(get("/test/invalid-period-blank"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Некорректный период запроса"));
    }

    @Test
    @DisplayName("Отсутствует обязательный @RequestParam -> 400 с именем параметра")
    void shouldReturn400WhenRequiredParamMissing() throws Exception {
        mockMvc.perform(get("/test/required-param"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("currency")));
    }

    @Test
    @DisplayName("Некорректный тип path-переменной -> 400 Bad Request")
    void shouldReturn400OnTypeMismatch() throws Exception {
        mockMvc.perform(get("/test/type-mismatch/abc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Некорректное значение параметра 'id'"));
    }

    @Test
    @DisplayName("DateTimeParseException -> 400 Bad Request")
    void shouldReturn400OnDateTimeParseException() throws Exception {
        mockMvc.perform(get("/test/invalid-date"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Некорректная дата или часовой пояс"));
    }

    @Test
    @DisplayName("Несуществующий маршрут -> 404 Not Found")
    void shouldReturn404OnNoResourceFound() throws Exception {
        mockMvc.perform(get("/test/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.type").value("Not Found"));
    }

    @Test
    @DisplayName("ConstraintViolationException -> 400 Bad Request")
    void shouldReturn400OnConstraintViolation() throws Exception {
        mockMvc.perform(get("/test/constraint-violation"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Некорректные параметры запроса"));
    }

    @Test
    @DisplayName("UnsupportedTemporalTypeException -> 500, не маскируется под 400")
    void shouldReturn500OnUnsupportedTemporalType() throws Exception {
        mockMvc.perform(get("/test/unsupported-temporal"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500));
    }

    @Test
    @DisplayName("ConstraintViolationException сохраняет путь вложенного поля и индекс списка")
    void shouldFormatNestedConstraintViolationPath() throws Exception {
        mockMvc.perform(get("/test/nested-constraint-violation"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Параметр 'items[0].currency': currency обязателен"));
    }

    @Test
    @DisplayName("POST без Content-Type в Spring MVC трактуется как application/octet-stream -> 415")
    void shouldReturn415WhenContentTypeMissing() throws Exception {
        mockMvc.perform(post("/test/validate-body")
                        .content("{}"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.status").value(415))
                .andExpect(jsonPath("$.message").value(
                        "Неподдерживаемый Content-Type: application/octet-stream"
                ));
    }

    @Test
    @DisplayName("HttpMediaTypeNotSupportedException с null Content-Type -> 415 без 'null' в сообщении")
    void shouldReturn415WithFallbackWhenExceptionContentTypeIsNull() {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();
        HttpMediaTypeNotSupportedException ex = new HttpMediaTypeNotSupportedException("Content-Type is missing");

        var response = handler.handleUnsupportedMediaType(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().status()).isEqualTo(415);
        assertThat(response.getBody().message()).isEqualTo("Неподдерживаемый Content-Type: отсутствует");
    }

    record SampleRequest(
            @NotBlank(message = "first обязателен") String first,
            @NotBlank(message = "second обязателен") String second
    ) {}

    record NestedItem(
            @NotBlank(message = "currency обязателен") String currency
    ) {}

    record NestedWrapper(
            @Valid List<NestedItem> items
    ) {}

    @RestController
    static class StubController {

        @GetMapping("/test/invalid-period")
        void invalidPeriod() {
            throw new InvalidPeriodException("from > to");
        }

        @GetMapping("/test/missing-rate")
        void missingRate() {
            throw new MissingExchangeRateException("Нет курса для CHF");
        }

        @GetMapping("/test/business-error")
        void businessError() {
            throw new BusinessValidationException("Некорректная операция");
        }

        @PostMapping("/test/validate-body")
        void validateBody(
                @Valid
                @RequestBody
                SampleRequest request
        ) {
        }

        @GetMapping("/test/validate-param/{userId}")
        void validateParam(
                @PathVariable
                @NotBlank(message = "не может быть пустым")
                String userId
        ) {
        }

        @GetMapping("/test/unexpected")
        void unexpected() {
            throw new IllegalStateException("secret-db-error");
        }

        @GetMapping("/test/invalid-period-blank")
        void invalidPeriodBlank() {
            throw new InvalidPeriodException("   ");
        }

        @GetMapping("/test/required-param")
        void requiredParam(@RequestParam String currency) {
        }

        @GetMapping("/test/type-mismatch/{id}")
        void typeMismatch(@PathVariable Long id) {
        }

        @GetMapping("/test/constraint-violation")
        void constraintViolation() {
            throw new ConstraintViolationException(Set.of());
        }

        @GetMapping("/test/nested-constraint-violation")
        void nestedConstraintViolation() {
            try (var factory = Validation.buildDefaultValidatorFactory()) {
                var violations = factory.getValidator().validate(
                        new NestedWrapper(List.of(new NestedItem("  ")))
                );
                throw new ConstraintViolationException(violations);
            }
        }

        @GetMapping("/test/invalid-zone")
        ZoneId invalidZone() {
            return ZoneId.of("Mars/Olympus");
        }

        @GetMapping("/test/invalid-date")
        LocalDate invalidDate() {
            return LocalDate.parse("not-a-date");
        }

        @GetMapping("/test/unsupported-temporal")
        void unsupportedTemporal() {
            throw new UnsupportedTemporalTypeException("Unsupported field: HourOfDay");
        }
    }
}
