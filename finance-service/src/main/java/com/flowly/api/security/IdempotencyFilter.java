package com.flowly.api.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowly.api.config.openapi.paths.ApiPaths;
import com.flowly.api.model.response.HttpErrorResponse;
import com.flowly.api.service.IdempotencyService;
import com.flowly.api.service.IdempotencyService.AcquireOutcome;
import com.flowly.api.service.IdempotencyService.AcquireResult;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.util.StreamUtils;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Set;

/**
 * Обеспечивает идемпотентность мутирующих POST-запросов (operations, accounts, categories, tags)
 * при повторной отправке из офлайн-очереди по заголовку {@code Idempotency-Key}.
 */
@Slf4j
@RequiredArgsConstructor
public class IdempotencyFilter extends OncePerRequestFilter {

    public static final String IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";
    public static final String REPLAYED_HEADER = "X-Idempotent-Replayed";
    private static final int MAX_KEY_LENGTH = 64;

    private static final Set<String> SUPPORTED_PATHS = Set.of(
            ApiPaths.OPERATIONS,
            ApiPaths.ACCOUNTS,
            ApiPaths.CATEGORIES,
            ApiPaths.TAGS
    );

    private final IdempotencyService idempotencyService;
    private final ObjectMapper objectMapper;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!HttpMethod.POST.matches(request.getMethod())) {
            return true;
        }
        String path = normalizePath(request.getRequestURI());
        if (!SUPPORTED_PATHS.contains(path)) {
            return true;
        }
        String key = request.getHeader(IDEMPOTENCY_KEY_HEADER);
        return key == null || key.isBlank();
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String idempotencyKey = request.getHeader(IDEMPOTENCY_KEY_HEADER).trim();
        if (idempotencyKey.length() > MAX_KEY_LENGTH) {
            writeError(
                    response,
                    HttpStatus.BAD_REQUEST,
                    "Заголовок Idempotency-Key не должен превышать " + MAX_KEY_LENGTH + " символов"
            );
            return;
        }

        String userKeycloakId = extractUserKeycloakId();
        if (userKeycloakId == null) {
            filterChain.doFilter(request, response);
            return;
        }

        String normalizedPath = normalizePath(request.getRequestURI());
        CachedBodyHttpServletRequest wrappedRequest = new CachedBodyHttpServletRequest(request);
        String requestHash = computeSha256(normalizedPath, wrappedRequest.getCachedBody());

        AcquireResult acquire = idempotencyService.tryAcquire(
                userKeycloakId,
                idempotencyKey,
                normalizedPath,
                requestHash
        );

        if (acquire.outcome() == AcquireOutcome.REPLAY) {
            writeReplay(response, acquire.responseStatus(), acquire.responseBody());
            return;
        }
        if (acquire.outcome() == AcquireOutcome.CONFLICT_IN_PROGRESS) {
            writeError(
                    response,
                    HttpStatus.CONFLICT,
                    "Запрос с этим Idempotency-Key уже выполняется"
            );
            return;
        }
        if (acquire.outcome() == AcquireOutcome.PAYLOAD_MISMATCH) {
            writeError(
                    response,
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Idempotency-Key уже использован с другим телом запроса"
            );
            return;
        }

        ContentCachingResponseWrapper responseWrapper = new ContentCachingResponseWrapper(response);
        boolean released = false;
        try {
            filterChain.doFilter(wrappedRequest, responseWrapper);
            int status = responseWrapper.getStatus();
            if (status >= 200 && status < 300) {
                String body = new String(responseWrapper.getContentAsByteArray(), StandardCharsets.UTF_8);
                idempotencyService.complete(userKeycloakId, idempotencyKey, status, body);
            } else {
                idempotencyService.releaseOnFailure(userKeycloakId, idempotencyKey);
                released = true;
            }
        } catch (Exception ex) {
            if (!released) {
                safeRelease(userKeycloakId, idempotencyKey);
            }
            throw ex;
        } finally {
            responseWrapper.copyBodyToResponse();
        }
    }

    private void safeRelease(String userKeycloakId, String idempotencyKey) {
        try {
            idempotencyService.releaseOnFailure(userKeycloakId, idempotencyKey);
        } catch (Exception cleanupEx) {
            log.warn("Не удалось освободить Idempotency-Key после ошибки: {}", cleanupEx.getMessage());
        }
    }

    private void writeReplay(HttpServletResponse response, int status, String body) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader(REPLAYED_HEADER, "true");
        if (body != null && !body.isEmpty()) {
            response.getWriter().write(body);
        }
    }

    private void writeError(HttpServletResponse response, HttpStatus status, String message) throws IOException {
        HttpErrorResponse error = new HttpErrorResponse(status.value(), status.getReasonPhrase(), message);
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write(objectMapper.writeValueAsString(error));
    }

    private String extractUserKeycloakId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.getPrincipal() instanceof Jwt jwt) {
            String subject = jwt.getSubject();
            if (subject != null && !subject.isBlank()) {
                return subject.trim();
            }
        }
        return null;
    }

    private static String normalizePath(String uri) {
        if (uri == null) {
            return "";
        }
        if (uri.length() > 1 && uri.endsWith("/")) {
            return uri.substring(0, uri.length() - 1);
        }
        return uri;
    }

    private static String computeSha256(String path, byte[] body) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update("POST:".getBytes(StandardCharsets.UTF_8));
            digest.update(path.getBytes(StandardCharsets.UTF_8));
            digest.update((byte) ':');
            if (body != null) {
                digest.update(body);
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 недоступен", ex);
        }
    }

    private static final class CachedBodyHttpServletRequest extends HttpServletRequestWrapper {

        private final byte[] cachedBody;

        CachedBodyHttpServletRequest(HttpServletRequest request) throws IOException {
            super(request);
            this.cachedBody = StreamUtils.copyToByteArray(request.getInputStream());
        }

        byte[] getCachedBody() {
            return cachedBody;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream byteStream = new ByteArrayInputStream(cachedBody);
            return new ServletInputStream() {
                @Override
                public boolean isFinished() {
                    return byteStream.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener readListener) {
                    // синхронное чтение из памяти
                }

                @Override
                public int read() {
                    return byteStream.read();
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }
    }
}

