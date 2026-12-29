package com.flowly.currency.model.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record ConvertAmountRequest(
        @NotNull(message = "не может быть null")
        BigDecimal amount,
        @NotBlank(message = "не может быть пустым")
        String fromCurrency,
        @NotBlank(message = "не может быть пустым")
        String toCurrency
) {
}

