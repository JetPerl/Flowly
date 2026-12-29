package com.flowly.currency.service.impl;

import com.flowly.currency.exception.BusinessValidationException;
import com.flowly.currency.exception.ResourceNotFoundException;
import com.flowly.currency.model.entity.Currency;
import com.flowly.currency.model.entity.UserConverterCurrency;
import com.flowly.currency.model.entity.UserCurrencyId;
import com.flowly.currency.model.entity.UserCurrencyPreferences;
import com.flowly.currency.model.entity.UserFavoriteCurrency;
import com.flowly.currency.repository.CurrencyRepository;
import com.flowly.currency.repository.UserConverterCurrencyRepository;
import com.flowly.currency.repository.UserCurrencyPreferencesRepository;
import com.flowly.currency.repository.UserFavoriteCurrencyRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("Тесты пользовательских настроек валют (UserCurrencyPreferencesServiceImpl)")
class UserCurrencyPreferencesServiceTest {

    private static final String USER_ID = "kc-user-1";

    @Mock
    private CurrencyRepository currencyRepository;
    @Mock
    private UserCurrencyPreferencesRepository preferencesRepository;
    @Mock
    private UserFavoriteCurrencyRepository favoriteRepository;
    @Mock
    private UserConverterCurrencyRepository converterRepository;

    private UserCurrencyPreferencesServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new UserCurrencyPreferencesServiceImpl(
                currencyRepository,
                preferencesRepository,
                favoriteRepository,
                converterRepository
        );
    }

    private Currency active(String code) {
        return Currency.builder().code(code).nameRu(code).symbol(code).isActive(true).build();
    }

    private UserCurrencyPreferences prefs(boolean favInit, boolean convInit) {
        return UserCurrencyPreferences.builder()
                .userKeycloakId(USER_ID)
                .favoritesInitialized(favInit)
                .converterInitialized(convInit)
                .build();
    }

    @Test
    @DisplayName("Инициализирует избранные по умолчанию EUR и USD только для нового пользователя")
    void getFavorites_initializesDefaultsForNewUser() {
        when(preferencesRepository.findById(USER_ID)).thenReturn(Optional.of(prefs(false, false)));
        when(currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc())
                .thenReturn(List.of(active("BYN"), active("EUR"), active("USD")));
        when(favoriteRepository.findAllByIdUserKeycloakIdOrderBySortOrderAscCreatedAtAsc(USER_ID))
                .thenReturn(List.of(
                        UserFavoriteCurrency.builder().id(new UserCurrencyId(USER_ID, "EUR")).sortOrder(0).build(),
                        UserFavoriteCurrency.builder().id(new UserCurrencyId(USER_ID, "USD")).sortOrder(1).build()
                ));

        List<String> result = service.getFavorites(USER_ID);

        assertEquals(List.of("EUR", "USD"), result);
        verify(preferencesRepository).insertIfAbsent(USER_ID);
        verify(preferencesRepository).save(any(UserCurrencyPreferences.class));
    }

    @Test
    @DisplayName("Сохраняет пустое избранное, если пользователь уже инициализирован и всё удалил")
    void getFavorites_preservesEmptyListWhenAlreadyInitialized() {
        when(preferencesRepository.findById(USER_ID)).thenReturn(Optional.of(prefs(true, false)));
        when(favoriteRepository.findAllByIdUserKeycloakIdOrderBySortOrderAscCreatedAtAsc(USER_ID))
                .thenReturn(List.of());

        List<String> result = service.getFavorites(USER_ID);

        assertTrue(result.isEmpty());
        verify(favoriteRepository, never()).save(any());
    }

    @Test
    @DisplayName("Запрещает удаление последней валюты конвертера")
    void removeConverterCurrency_rejectsLastCurrency() {
        when(preferencesRepository.findById(USER_ID)).thenReturn(Optional.of(prefs(false, true)));
        when(converterRepository.findAllByIdUserKeycloakIdOrderBySortOrderAsc(USER_ID))
                .thenReturn(List.of(
                        UserConverterCurrency.builder()
                                .id(new UserCurrencyId(USER_ID, "BYN"))
                                .sortOrder(0)
                                .createdAt(OffsetDateTime.now())
                                .updatedAt(OffsetDateTime.now())
                                .build()
                ));

        assertThrows(BusinessValidationException.class, () -> service.removeConverterCurrency(USER_ID, "BYN"));
    }

    @Test
    @DisplayName("reorderConverterCurrencies дедуплицирует и сохраняет порядок sortOrder")
    void reorderConverterCurrencies_deduplicatesAndSavesOrder() {
        when(preferencesRepository.findById(USER_ID)).thenReturn(Optional.of(prefs(true, true)));
        when(currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc())
                .thenReturn(List.of(active("BYN"), active("EUR"), active("USD"), active("PLN")));

        List<String> result = service.reorderConverterCurrencies(USER_ID, List.of("pln", "USD", "usd", "BYN"));

        assertEquals(List.of("PLN", "USD", "BYN"), result);
        ArgumentCaptor<UserConverterCurrency> captor = ArgumentCaptor.forClass(UserConverterCurrency.class);
        verify(converterRepository, org.mockito.Mockito.times(3)).save(captor.capture());
        List<UserConverterCurrency> saved = captor.getAllValues();
        assertEquals("PLN", saved.get(0).getId().getCurrencyCode());
        assertEquals(0, saved.get(0).getSortOrder());
        assertEquals("USD", saved.get(1).getId().getCurrencyCode());
        assertEquals(1, saved.get(1).getSortOrder());
        assertEquals("BYN", saved.get(2).getId().getCurrencyCode());
        assertEquals(2, saved.get(2).getSortOrder());
    }

    @Test
    @DisplayName("addFavorite выбрасывает ResourceNotFoundException для неизвестной валюты")
    void addFavorite_throwsNotFoundForUnknownCurrency() {
        when(currencyRepository.findByCodeAndIsActiveTrue("ZZZ")).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> service.addFavorite(USER_ID, "zzz"));
    }

    @Test
    @DisplayName("deleteAllUserData удаляет все данные пользователя")
    void deleteAllUserData_deletesAllTables() {
        service.deleteAllUserData(USER_ID);
        verify(favoriteRepository).deleteByIdUserKeycloakId(USER_ID);
        verify(converterRepository).deleteByIdUserKeycloakId(USER_ID);
        verify(preferencesRepository).deleteById(USER_ID);
    }
}

