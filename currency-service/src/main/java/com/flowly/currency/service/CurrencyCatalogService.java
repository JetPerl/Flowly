package com.flowly.currency.service;

import com.flowly.currency.model.response.CurrencyResponse;

import java.util.List;

public interface CurrencyCatalogService {

    List<CurrencyResponse> getActiveCurrencies();
}

