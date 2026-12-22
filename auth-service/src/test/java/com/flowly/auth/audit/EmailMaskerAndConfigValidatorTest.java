package com.flowly.auth.audit;

import com.flowly.auth.config.KeycloakConfigValidator;
import com.flowly.auth.config.KeycloakProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

@DisplayName("Маскировка PII email и fail-fast валидация секрета Keycloak")
class EmailMaskerAndConfigValidatorTest {

    @Test
    @DisplayName("EmailMasker корректно маскирует различные форматы email")
    void masksEmailsSafely() {
        assertEquals("j***@example.com", EmailMasker.mask("john.doe@example.com"));
        assertEquals("***@x.io", EmailMasker.mask("a@x.io"));
        assertEquals("unknown", EmailMasker.mask(null));
        assertEquals("unknown", EmailMasker.mask("   "));
        assertEquals("***", EmailMasker.mask("not-an-email"));
    }

    @Test
    @DisplayName("KeycloakConfigValidator падает при пустом секрете, если requireClientSecret=true")
    void configValidator_failsFastWhenSecretRequiredAndMissing() {
        KeycloakProperties missingRequired = new KeycloakProperties(
                "http://localhost:8180", "flowly", "flowly-auth-service", "",
                "", "", true, true, Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        KeycloakConfigValidator strictValidator = new KeycloakConfigValidator(missingRequired);
        assertThrows(IllegalStateException.class, strictValidator::validate);

        KeycloakProperties missingOptional = new KeycloakProperties(
                "http://localhost:8180", "flowly", "flowly-auth-service", "",
                "", "", true, false, Duration.ofSeconds(3), Duration.ofSeconds(5)
        );
        assertDoesNotThrow(() -> new KeycloakConfigValidator(missingOptional).validate());
    }
}

