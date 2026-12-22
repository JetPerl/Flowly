package com.flowly.auth.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("Тесты нормализации CORS-настроек (CorsProperties)")
class CorsPropertiesTest {

    @Test
    @DisplayName("Null-список преобразуется в пустой список")
    void handlesNullList() {
        CorsProperties props = new CorsProperties(null);
        assertTrue(props.allowedOrigins().isEmpty());
    }

    @Test
    @DisplayName("Обрезает пробелы, отбрасывает пустые элементы и дубликаты")
    void trimsAndDeduplicatesOrigins() {
        CorsProperties props = new CorsProperties(Arrays.asList(
                " https://app.flowly.dev ",
                null,
                "   ",
                "https://app.flowly.dev",
                "http://localhost:8080"
        ));
        assertEquals(List.of("https://app.flowly.dev", "http://localhost:8080"), props.allowedOrigins());
    }
}

