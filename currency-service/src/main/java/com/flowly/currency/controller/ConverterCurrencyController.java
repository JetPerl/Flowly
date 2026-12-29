package com.flowly.currency.controller;

import com.flowly.currency.config.openapi.paths.ApiPaths;
import com.flowly.currency.model.request.AddCurrencyRequest;
import com.flowly.currency.model.request.UpdateCurrencyOrderRequest;
import com.flowly.currency.model.response.CurrencyListResponse;
import com.flowly.currency.service.UserCurrencyPreferencesService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(ApiPaths.CONVERTER)
@RequiredArgsConstructor
@Tag(name = "Конвертер", description = "Персональный список и порядок валют конвертера")
public class ConverterCurrencyController {

    private final UserCurrencyPreferencesService preferencesService;

    @Operation(summary = "Получение списка валют конвертера пользователя")
    @GetMapping("/currencies")
    public ResponseEntity<CurrencyListResponse> getConverterCurrencies(
            Authentication authentication,
            @RequestParam(required = false) String mainCurrency
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(
                preferencesService.getConverterCurrencies(authentication.getName(), mainCurrency)
        ));
    }

    @Operation(summary = "Добавление валюты в конвертер")
    @PostMapping("/currencies")
    public ResponseEntity<CurrencyListResponse> addConverterCurrency(
            Authentication authentication,
            @Valid @RequestBody AddCurrencyRequest request
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(
                preferencesService.addConverterCurrency(authentication.getName(), request.code())
        ));
    }

    @Operation(summary = "Удаление валюты из конвертера")
    @DeleteMapping("/currencies/{code}")
    public ResponseEntity<CurrencyListResponse> removeConverterCurrency(
            Authentication authentication,
            @PathVariable String code
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(
                preferencesService.removeConverterCurrency(authentication.getName(), code)
        ));
    }

    @Operation(summary = "Сохранение порядка валют в конвертере")
    @PutMapping("/currencies/order")
    public ResponseEntity<CurrencyListResponse> updateOrder(
            Authentication authentication,
            @Valid @RequestBody UpdateCurrencyOrderRequest request
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(
                preferencesService.reorderConverterCurrencies(authentication.getName(), request.currencies())
        ));
    }
}

