package com.flowly.currency.controller;

import com.flowly.currency.config.openapi.paths.ApiPaths;
import com.flowly.currency.model.response.RateHistoryResponse;
import com.flowly.currency.model.response.RatesSnapshotResponse;
import com.flowly.currency.service.RateHistoryService;
import com.flowly.currency.service.RateService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping(ApiPaths.RATES)
@RequiredArgsConstructor
@Tag(name = "Курсы валют", description = "Публичные актуальные курсы валют")
public class RateController {

    private final RateService rateService;
    private final RateHistoryService rateHistoryService;

    @Operation(summary = "Получение курсов валют", description = "Возвращает словарь code -> rateToByn")
    @GetMapping
    public ResponseEntity<Map<String, Double>> getRates() {
        return ResponseEntity.ok(rateService.getRatesMap());
    }

    @Operation(summary = "Получение курсов валют с метаданными")
    @GetMapping("/details")
    public ResponseEntity<RatesSnapshotResponse> getRatesDetails() {
        return ResponseEntity.ok(rateService.getRatesSnapshot());
    }

    @Operation(summary = "Получение истории курса валютной пары")
    @GetMapping("/history")
    public ResponseEntity<RateHistoryResponse> getRateHistory(
            @RequestParam String from,
            @RequestParam String to,
            @RequestParam(defaultValue = "1m") String period
    ) {
        return ResponseEntity.ok(rateHistoryService.getRateHistory(from, to, period));
    }
}

