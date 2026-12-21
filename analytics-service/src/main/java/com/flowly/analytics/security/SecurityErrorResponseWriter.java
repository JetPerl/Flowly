package com.flowly.analytics.security;

import com.flowly.analytics.model.response.HttpErrorResponse;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;

final class SecurityErrorResponseWriter {

    private SecurityErrorResponseWriter() {}

    static void write(
            HttpServletResponse response,
            ObjectMapper objectMapper,
            HttpErrorResponse body
    ) throws IOException {
        write(response, objectMapper, body, Map.of());
    }

    static void write(
            HttpServletResponse response,
            ObjectMapper objectMapper,
            HttpErrorResponse body,
            Map<String, String> extraHeaders
    ) throws IOException {
        if (response.isCommitted()) {
            return;
        }
        response.setStatus(body.status());
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        extraHeaders.forEach(response::setHeader);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        objectMapper.writeValue(response.getWriter(), body);
    }
}
