package com.flowly.auth.validation;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Тесты валидатора пароля (ValidPasswordValidator)")
class ValidPasswordValidatorTest {

    private final ValidPasswordValidator validator = new ValidPasswordValidator();

    @ParameterizedTest
    @ValueSource(strings = {
            "Abcdef12",
            "ABCDEF12",
            "pass1234!",
            "A1bcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ012345678" // 72 chars
    })
    @DisplayName("Пропускает валидные пароли длиной 8–72 символа")
    void acceptsValidPasswords(String password) {
        assertTrue(validator.isValid(password, null));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "Abcd123",              // 7 chars
            "abcdefgh",             // no digits
            "12345678",             // no letters
            "Пароль123",            // cyrillic only, no latin
            "Pass 1234",            // space inside
            " Pass1234"             // leading space
    })
    @DisplayName("Отклоняет слабые пароли и пароли с пробелами")
    void rejectsInvalidPasswords(String password) {
        assertFalse(validator.isValid(password, null));
    }

    @Test
    @DisplayName("Отклоняет пароль длиной 73 символа")
    void rejectsPasswordOver72Chars() {
        String tooLong = "A1" + "a".repeat(71);
        assertFalse(validator.isValid(tooLong, null));
    }
}

