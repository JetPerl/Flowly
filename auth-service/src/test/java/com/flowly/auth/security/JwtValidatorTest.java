package com.flowly.auth.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Валидация issuer и audience JWT в auth-service")
class JwtValidatorTest {

    private static final String ISSUER = "http://localhost:8180/realms/flowly";

    @Test
    @DisplayName("Пропускает токен с корректным issuer и audience")
    void validatesIssuerAndExpectedAudience() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, "flowly-auth-service");
        Jwt validJwt = Jwt.withTokenValue("tok")
                .header("alg", "RS256")
                .issuer(ISSUER)
                .subject("sub-1")
                .audience(List.of("flowly-auth-service", "flowly-backend"))
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();

        OAuth2TokenValidatorResult result = validator.validate(validJwt);
        assertFalse(result.hasErrors());
    }

    @Test
    @DisplayName("Отклоняет токен с чужой audience")
    void rejectsWrongAudience() {
        OAuth2TokenValidator<Jwt> validator = SecurityConfig.buildJwtValidator(ISSUER, "flowly-auth-service");
        Jwt wrongAudJwt = Jwt.withTokenValue("tok")
                .header("alg", "RS256")
                .issuer(ISSUER)
                .subject("sub-1")
                .audience(List.of("other-client"))
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();

        OAuth2TokenValidatorResult result = validator.validate(wrongAudJwt);
        assertTrue(result.hasErrors());
    }
}

