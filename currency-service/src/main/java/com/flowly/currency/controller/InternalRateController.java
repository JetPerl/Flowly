package com.flowly.currency.controller;

import com.flowly.currency.config.openapi.paths.ApiPaths;
import com.flowly.currency.model.request.ConvertAmountRequest;
import com.flowly.currency.model.response.ConvertAmountResponse;
import com.flowly.currency.model.response.InternalRatesResponse;
import com.flowly.currency.service.RateService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

@RestController
@RequestMapping(ApiPaths.INTERNAL_RATES)
@RequiredArgsConstructor
public class InternalRateController {

    private final RateService rateService;

    @GetMapping
    public ResponseEntity<InternalRatesResponse> getInternalRates() {
        return ResponseEntity.ok(rateService.getInternalRates());
    }

    @PostMapping("/convert")
    public ResponseEntity<ConvertAmountResponse> convert(@Valid @RequestBody ConvertAmountRequest request) {
        BigDecimal converted = rateService.convert(request.amount(), request.fromCurrency(), request.toCurrency());
        return ResponseEntity.ok(new ConvertAmountResponse(
                request.amount(),
                request.fromCurrency().trim().toUpperCase(),
                request.toCurrency().trim().toUpperCase(),
                converted
        ));
    }
}

