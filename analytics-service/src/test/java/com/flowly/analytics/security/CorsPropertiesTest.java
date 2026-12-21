package com.flowly.analytics.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DisplayName("Нормализация разрешённых origins (CorsProperties)")
class CorsPropertiesTest {

    @Test
    @DisplayName("null преобразуется в пустой неизменяемый список")
    void shouldReturnEmptyListWhenNull() {
        CorsProperties props = new CorsProperties(null);

        assertThat(props.allowedOrigins()).isEmpty();
        assertThatThrownBy(() -> props.allowedOrigins().add("http://localhost:3000"))
                .isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    @DisplayName("Убирает null, пустые строки, пробелы и дубликаты, сохраняя порядок")
    void shouldNormalizeAndDeduplicateOrigins() {
        CorsProperties props = new CorsProperties(Arrays.asList(
                null,
                "   ",
                " http://localhost:3000 ",
                "http://localhost:8080",
                "http://localhost:3000",
                ""
        ));

        assertThat(props.allowedOrigins())
                .containsExactly("http://localhost:3000", "http://localhost:8080");
    }
}
