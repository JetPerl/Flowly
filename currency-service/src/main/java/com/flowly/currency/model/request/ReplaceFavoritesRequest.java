package com.flowly.currency.model.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.List;

public record ReplaceFavoritesRequest(
        @NotNull(message = "не может быть null")
        List<@NotBlank @Pattern(regexp = "^[A-Za-z]{3,10}$", message = "некорректный код валюты") String> currencies
) {
}

