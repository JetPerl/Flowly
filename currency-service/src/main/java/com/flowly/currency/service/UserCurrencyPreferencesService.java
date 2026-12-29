package com.flowly.currency.service;

import java.util.List;

public interface UserCurrencyPreferencesService {

    List<String> getFavorites(String userKeycloakId);

    List<String> addFavorite(String userKeycloakId, String currencyCode);

    List<String> removeFavorite(String userKeycloakId, String currencyCode);

    List<String> replaceFavorites(String userKeycloakId, List<String> currencyCodes);

    List<String> getConverterCurrencies(String userKeycloakId, String mainCurrency);

    List<String> addConverterCurrency(String userKeycloakId, String currencyCode);

    List<String> removeConverterCurrency(String userKeycloakId, String currencyCode);

    List<String> reorderConverterCurrencies(String userKeycloakId, List<String> currencyCodes);

    void deleteAllUserData(String userKeycloakId);
}

