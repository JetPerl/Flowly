package com.flowly.auth.handler;

import com.flowly.auth.exception.AccountDisabledException;
import com.flowly.auth.exception.BusinessValidationException;
import com.flowly.auth.exception.ConflictException;
import com.flowly.auth.exception.DownstreamServiceException;
import com.flowly.auth.exception.InvalidCredentialsException;
import com.flowly.auth.exception.InvalidRequestException;
import com.flowly.auth.exception.ResourceNotFoundException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = GlobalExceptionHandlerTest.StubController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import({
        GlobalExceptionHandler.class,
        GlobalExceptionHandlerTest.StubController.class
})
@DisplayName("Глобальная обработка ошибок auth-service (GlobalExceptionHandler)")
class GlobalExceptionHandlerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @Test
    @DisplayName("InvalidRequestException -> 400 Bad Request")
    void shouldReturn400OnInvalidRequest() throws Exception {
        mockMvc.perform(get("/test/invalid-request"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Слабый пароль"));
    }

    @Test
    @DisplayName("InvalidCredentialsException -> 401 с Cache-Control: no-store")
    void shouldReturn401OnInvalidCredentials() throws Exception {
        mockMvc.perform(get("/test/invalid-credentials"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.message").value("Неверный пароль"));
    }

    @Test
    @DisplayName("AccountDisabledException -> 403 с Cache-Control: no-store")
    void shouldReturn403OnAccountDisabled() throws Exception {
        mockMvc.perform(get("/test/disabled"))
                .andExpect(status().isForbidden())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    @DisplayName("ResourceNotFoundException -> 404, ConflictException -> 409, BusinessValidationException -> 422")
    void shouldMapDomainExceptionsToStandardStatuses() throws Exception {
        mockMvc.perform(get("/test/not-found"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
        mockMvc.perform(get("/test/conflict"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409));
        mockMvc.perform(get("/test/business"))
                .andExpect(status().isUnprocessableContent())
                .andExpect(jsonPath("$.status").value(422));
    }

    @Test
    @DisplayName("DownstreamServiceException -> 502 и 503")
    void shouldReturnDownstreamStatusCodes() throws Exception {
        mockMvc.perform(get("/test/bad-gateway"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.status").value(502));
        mockMvc.perform(get("/test/unavailable"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503));
    }

    @Test
    @DisplayName("MethodArgumentNotValidException -> 400 с отсортированным списком полей")
    void shouldReturn400WithSortedFieldErrors() throws Exception {
        mockMvc.perform(post("/test/body")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"second\":\"\",\"first\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Поле 'first': first обязателен; Поле 'second': second обязателен"));
    }

    @Test
    @DisplayName("Некорректный JSON, невалидный UUID, 405, 415 и 500 без утечки деталей")
    void shouldHandleTransportAndUnexpectedErrors() throws Exception {
        mockMvc.perform(post("/test/body")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{broken"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/test/uuid/not-a-uuid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("id")));

        mockMvc.perform(get("/test/body"))
                .andExpect(status().isMethodNotAllowed());

        mockMvc.perform(post("/test/body")
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("hello"))
                .andExpect(status().isUnsupportedMediaType());

        mockMvc.perform(get("/test/unexpected"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.message", not(containsString("internal-secret-stack"))));
    }

    record SampleBody(
            @NotBlank(message = "first обязателен") String first,
            @NotBlank(message = "second обязателен") String second
    ) {
    }

    @RestController
    static class StubController {
        @GetMapping("/test/invalid-request")
        void invalidRequest() {
            throw new InvalidRequestException("Слабый пароль");
        }

        @GetMapping("/test/invalid-credentials")
        void invalidCredentials() {
            throw new InvalidCredentialsException("Неверный пароль");
        }

        @GetMapping("/test/disabled")
        void disabled() {
            throw new AccountDisabledException("Заблокирован");
        }

        @GetMapping("/test/not-found")
        void notFound() {
            throw new ResourceNotFoundException("Нет пользователя");
        }

        @GetMapping("/test/conflict")
        void conflict() {
            throw new ConflictException("Уже существует");
        }

        @GetMapping("/test/business")
        void business() {
            throw new BusinessValidationException("Нельзя удалить себя");
        }

        @GetMapping("/test/bad-gateway")
        void badGateway() {
            throw new DownstreamServiceException(HttpStatus.BAD_GATEWAY, "Core недоступен");
        }

        @GetMapping("/test/unavailable")
        void unavailable() {
            throw new DownstreamServiceException(HttpStatus.SERVICE_UNAVAILABLE, "Keycloak недоступен");
        }

        @GetMapping("/test/unexpected")
        void unexpected() {
            throw new IllegalStateException("internal-secret-stack");
        }

        @GetMapping("/test/uuid/{id}")
        void uuid(@PathVariable UUID id) {
        }

        @PostMapping("/test/body")
        void body(@Valid @RequestBody SampleBody body) {
        }
    }
}

