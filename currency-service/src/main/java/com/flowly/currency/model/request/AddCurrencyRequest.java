package com.flowly.currency.model.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record AddCurrencyRequest(
        @NotBlank(message = "не может быть пустым")
        @Pattern(regexp = "^[A-Za-z]{3,10}$", message = "должно содержать код валюты (3-10 латинских букв)")
        String code
) {
}

