package com.flowly.analytics.security;

import com.flowly.analytics.model.response.HttpErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class CustomAuthenticationEntryPoint implements AuthenticationEntryPoint {

    private static final String BEARER_CHALLENGE = "Bearer";

    private final ObjectMapper objectMapper;

    @Override
    public void commence(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull AuthenticationException authException
    ) throws IOException {
        log.warn("Ошибка аутентификации [{} {}]: {}",
                request.getMethod(),
                request.getRequestURI(),
                authException.getMessage());

        SecurityErrorResponseWriter.write(
                response,
                objectMapper,
                HttpErrorResponse.unauthorized(),
                Map.of(HttpHeaders.WWW_AUTHENTICATE, BEARER_CHALLENGE)
        );
    }
}
