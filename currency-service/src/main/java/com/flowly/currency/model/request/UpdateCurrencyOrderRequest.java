package com.flowly.currency.model.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;

import java.util.List;

public record UpdateCurrencyOrderRequest(
        @NotEmpty(message = "не может быть пустым")
        List<@NotBlank @Pattern(regexp = "^[A-Za-z]{3,10}$", message = "некорректный код валюты") String> currencies
) {
}

