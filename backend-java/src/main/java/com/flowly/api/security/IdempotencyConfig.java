package com.flowly.api.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.flowly.api.service.IdempotencyService;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Регистрирует {@link IdempotencyFilter} только внутри Spring Security Filter Chain,
 * отключая автоматическую повторную регистрацию сервлет-фильтра в Tomcat.
 */
@Configuration
public class IdempotencyConfig {

    @Bean
    public IdempotencyFilter idempotencyFilter(IdempotencyService idempotencyService, ObjectMapper objectMapper) {
        return new IdempotencyFilter(idempotencyService, objectMapper);
    }

    @Bean
    public FilterRegistrationBean<IdempotencyFilter> idempotencyFilterRegistration(IdempotencyFilter idempotencyFilter) {
        FilterRegistrationBean<IdempotencyFilter> registration = new FilterRegistrationBean<>(idempotencyFilter);
        registration.setEnabled(false);
        return registration;
    }
}

