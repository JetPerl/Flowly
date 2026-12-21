package com.flowly.analytics.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("Валидация issuer и audience JWT (SecurityConfig.buildJwtValidator)")
class JwtValidatorTest {

    private static final String ISSUER = "http://localhost:8180/realms/flowly";

    @Test
    @DisplayName("Без expectedAudience токен без aud проходит валидацию")
    void shouldAcceptTokenWithoutAudienceWhenNotConfigured() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, "");
        Jwt jwt = baseJwt().build();

        assertThat(validator.validate(jwt).hasErrors()).isFalse();
    }

    @Test
    @DisplayName("При заданном expectedAudience отсутствие aud возвращает ошибку без NPE")
    void shouldRejectTokenWithoutAudienceWithoutNpe() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, "analytics-service");
        Jwt jwt = baseJwt().build();

        assertThat(validator.validate(jwt).hasErrors()).isTrue();
    }

    @Test
    @DisplayName("При несовпадающем aud токен отклоняется")
    void shouldRejectTokenWithWrongAudience() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, "analytics-service");
        Jwt jwt = baseJwt().audience(List.of("account")).build();

        assertThat(validator.validate(jwt).hasErrors()).isTrue();
    }

    @Test
    @DisplayName("При совпадающем aud (с учётом trim) токен проходит валидацию")
    void shouldAcceptTokenWithMatchingAudience() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, " analytics-service ");
        Jwt jwt = baseJwt().audience(List.of("account", "analytics-service")).build();

        assertThat(validator.validate(jwt).hasErrors()).isFalse();
    }

    private Jwt.Builder baseJwt() {
        return Jwt.withTokenValue("test-token")
                .header("alg", "RS256")
                .issuer(ISSUER)
                .subject("service-account-flowly-backend")
                .issuedAt(Instant.now().minusSeconds(10))
                .expiresAt(Instant.now().plusSeconds(300));
    }
}
