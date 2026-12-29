package com.flowly.api.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowly.api.service.IdempotencyService;
import com.flowly.api.service.IdempotencyService.AcquireResult;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.util.StreamUtils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты фильтра идемпотентности (IdempotencyFilter)")
class IdempotencyFilterTest {

    private static final String USER_SUB = "550e8400-e29b-41d4-a716-446655440000";

    @Mock
    private IdempotencyService idempotencyService;

    private IdempotencyFilter filter;

    @BeforeEach
    void setUp() {
        filter = new IdempotencyFilter(idempotencyService, new ObjectMapper());
        Jwt jwt = Jwt.withTokenValue("tok")
                .header("alg", "RS256")
                .subject(USER_SUB)
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Пропускает запрос без заголовка Idempotency-Key")
    void bypassesWhenHeaderMissing() throws Exception {
        MockHttpServletRequest req = postJson("/api/v1/operations", "{\"amount\":10}");
        MockHttpServletResponse res = new MockHttpServletResponse();
        AtomicInteger calls = new AtomicInteger();

        filter.doFilter(req, res, (r, s) -> calls.incrementAndGet());

        assertEquals(1, calls.get());
        verifyNoInteractions(idempotencyService);
    }

    @Test
    @DisplayName("Сохраняет успешный 201 ответ и позволяет прочитать тело запроса в контроллере")
    void storesResponseOn2xxSuccess() throws Exception {
        MockHttpServletRequest req = postJson("/api/v1/operations", "{\"amount\":42}");
        req.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-1");
        MockHttpServletResponse res = new MockHttpServletResponse();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-1"), eq("/api/v1/operations"), anyString()))
                .thenReturn(AcquireResult.acquired());

        FilterChain chain = (r, s) -> {
            String body = StreamUtils.copyToString(r.getInputStream(), StandardCharsets.UTF_8);
            assertEquals("{\"amount\":42}", body);
            s.setContentType(MediaType.APPLICATION_JSON_VALUE);
            ((jakarta.servlet.http.HttpServletResponse) s).setStatus(201);
            s.getWriter().write("{\"id\":101}");
            s.getWriter().flush();
        };

        filter.doFilter(req, res, chain);

        assertEquals(201, res.getStatus());
        assertEquals("{\"id\":101}", res.getContentAsString());
        verify(idempotencyService).complete(USER_SUB, "key-1", 201, "{\"id\":101}");
    }

    @Test
    @DisplayName("Возвращает сохранённый ответ с X-Idempotent-Replayed: true при повторном ключе")
    void replaysCompletedResponse() throws Exception {
        MockHttpServletRequest req = postJson("/api/v1/operations", "{\"amount\":42}");
        req.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-dup");
        MockHttpServletResponse res = new MockHttpServletResponse();
        AtomicInteger calls = new AtomicInteger();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-dup"), eq("/api/v1/operations"), anyString()))
                .thenReturn(AcquireResult.replay(201, "{\"id\":101}"));

        filter.doFilter(req, res, (r, s) -> calls.incrementAndGet());

        assertEquals(0, calls.get());
        assertEquals(201, res.getStatus());
        assertEquals("true", res.getHeader(IdempotencyFilter.REPLAYED_HEADER));
        assertEquals("{\"id\":101}", res.getContentAsString());
    }

    @Test
    @DisplayName("Возвращает 422 при несовпадении тела запроса и 409 при параллельном выполнении")
    void returns422OnPayloadMismatchAnd409OnInProgress() throws Exception {
        MockHttpServletRequest mismatchReq = postJson("/api/v1/accounts", "{\"name\":\"B\"}");
        mismatchReq.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-m");
        MockHttpServletResponse mismatchRes = new MockHttpServletResponse();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-m"), eq("/api/v1/accounts"), anyString()))
                .thenReturn(AcquireResult.payloadMismatch());
        filter.doFilter(mismatchReq, mismatchRes, (r, s) -> {});
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY.value(), mismatchRes.getStatus());

        MockHttpServletRequest conflictReq = postJson("/api/v1/accounts", "{\"name\":\"A\"}");
        conflictReq.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-c");
        MockHttpServletResponse conflictRes = new MockHttpServletResponse();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-c"), eq("/api/v1/accounts"), anyString()))
                .thenReturn(AcquireResult.conflictInProgress());
        filter.doFilter(conflictReq, conflictRes, (r, s) -> {});
        assertEquals(HttpStatus.CONFLICT.value(), conflictRes.getStatus());
    }

    @Test
    @DisplayName("Освобождает ключ при 4xx/5xx и при исключении")
    void releasesKeyOnFailureAndException() throws Exception {
        MockHttpServletRequest req400 = postJson("/api/v1/tags", "{\"name\":\"\"}");
        req400.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-err");
        MockHttpServletResponse res400 = new MockHttpServletResponse();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-err"), eq("/api/v1/tags"), anyString()))
                .thenReturn(AcquireResult.acquired());

        filter.doFilter(req400, res400, (r, s) ->
                ((jakarta.servlet.http.HttpServletResponse) s).setStatus(400));
        verify(idempotencyService).releaseOnFailure(USER_SUB, "key-err");

        MockHttpServletRequest reqBoom = postJson("/api/v1/categories", "{\"name\":\"X\"}");
        reqBoom.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "key-boom");
        MockHttpServletResponse resBoom = new MockHttpServletResponse();

        when(idempotencyService.tryAcquire(eq(USER_SUB), eq("key-boom"), eq("/api/v1/categories"), anyString()))
                .thenReturn(AcquireResult.acquired());

        assertThrows(RuntimeException.class, () ->
                filter.doFilter(reqBoom, resBoom, (r, s) -> {
                    throw new RuntimeException("boom");
                }));
        verify(idempotencyService).releaseOnFailure(USER_SUB, "key-boom");
    }

    @Test
    @DisplayName("Отклоняет Idempotency-Key длиннее 64 символов с 400 Bad Request")
    void rejectsTooLongKey() throws Exception {
        MockHttpServletRequest req = postJson("/api/v1/operations", "{}");
        req.addHeader(IdempotencyFilter.IDEMPOTENCY_KEY_HEADER, "k".repeat(65));
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, (r, s) -> {});

        assertEquals(HttpStatus.BAD_REQUEST.value(), res.getStatus());
        verifyNoInteractions(idempotencyService);
    }

    private MockHttpServletRequest postJson(String path, String json) {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", path);
        req.setContentType(MediaType.APPLICATION_JSON_VALUE);
        req.setContent(json.getBytes(StandardCharsets.UTF_8));
        return req;
    }
}
