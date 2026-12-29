package com.flowly.currency.controller;

import com.flowly.currency.config.openapi.paths.ApiPaths;
import com.flowly.currency.model.request.ReplaceFavoritesRequest;
import com.flowly.currency.model.response.CurrencyListResponse;
import com.flowly.currency.model.response.CurrencyResponse;
import com.flowly.currency.service.CurrencyCatalogService;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping(ApiPaths.CURRENCIES)
@RequiredArgsConstructor
@Tag(name = "Валюты", description = "Справочник валют и избранные валюты пользователя")
public class CurrencyController {

    private final CurrencyCatalogService currencyCatalogService;
    private final UserCurrencyPreferencesService preferencesService;

    @Operation(summary = "Получение справочника активных валют")
    @GetMapping
    public ResponseEntity<List<CurrencyResponse>> getCurrencies() {
        return ResponseEntity.ok(currencyCatalogService.getActiveCurrencies());
    }

    @Operation(summary = "Получение избранных валют текущего пользователя")
    @GetMapping("/favorites")
    public ResponseEntity<CurrencyListResponse> getFavorites(Authentication authentication) {
        return ResponseEntity.ok(new CurrencyListResponse(preferencesService.getFavorites(authentication.getName())));
    }

    @Operation(summary = "Добавить валюту в избранное")
    @PutMapping("/favorites/{code}")
    public ResponseEntity<CurrencyListResponse> addFavorite(
            Authentication authentication,
            @PathVariable String code
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(preferencesService.addFavorite(authentication.getName(), code)));
    }

    @Operation(summary = "Удалить валюту из избранного")
    @DeleteMapping("/favorites/{code}")
    public ResponseEntity<CurrencyListResponse> removeFavorite(
            Authentication authentication,
            @PathVariable String code
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(preferencesService.removeFavorite(authentication.getName(), code)));
    }

    @Operation(summary = "Заменить список избранных валют")
    @PutMapping("/favorites")
    public ResponseEntity<CurrencyListResponse> replaceFavorites(
            Authentication authentication,
            @Valid @RequestBody ReplaceFavoritesRequest request
    ) {
        return ResponseEntity.ok(new CurrencyListResponse(
                preferencesService.replaceFavorites(authentication.getName(), request.currencies())
        ));
    }
}

