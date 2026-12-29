package com.flowly.currency.service.impl;

import com.flowly.currency.model.entity.Currency;
import com.flowly.currency.model.response.CurrencyResponse;
import com.flowly.currency.repository.CurrencyRepository;
import com.flowly.currency.service.CurrencyCatalogService;
import com.flowly.currency.service.RateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CurrencyCatalogServiceImpl implements CurrencyCatalogService {

    private final CurrencyRepository currencyRepository;
    private final RateService rateService;

    @Override
    @Transactional(readOnly = true)
    public List<CurrencyResponse> getActiveCurrencies() {
        List<Currency> currencies = currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc();
        Map<String, BigDecimal> rates = rateService.getRatesDecimalMap();

        return currencies.stream()
                .map(currency -> {
                    String code = currency.getCode().toUpperCase();
                    BigDecimal rate = rates.get(code);
                    boolean hasRate = rate != null && rate.compareTo(BigDecimal.ZERO) > 0;
                    return new CurrencyResponse(
                            code,
                            currency.getNameRu(),
                            currency.getSymbol(),
                            currency.getDecimalDigits(),
                            currency.getCountryCode(),
                            currency.getFlagEmoji(),
                            currency.getSortOrder(),
                            hasRate ? rate : null,
                            hasRate
                    );
                })
                .toList();
    }
}

