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
import com.flowly.currency.service.UserCurrencyPreferencesService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class UserCurrencyPreferencesServiceImpl implements UserCurrencyPreferencesService {

    static final List<String> DEFAULT_FAVORITES = List.of("EUR", "USD");
    static final List<String> DEFAULT_CONVERTER_FALLBACKS = List.of("EUR", "USD", "PLN", "GBP", "BYN", "RUB");
    private static final int DEFAULT_CONVERTER_COUNT = 4;

    private final CurrencyRepository currencyRepository;
    private final UserCurrencyPreferencesRepository preferencesRepository;
    private final UserFavoriteCurrencyRepository favoriteRepository;
    private final UserConverterCurrencyRepository converterRepository;

    @Override
    @Transactional
    public List<String> getFavorites(String userKeycloakId) {
        UserCurrencyPreferences prefs = ensurePreferences(userKeycloakId);
        if (!prefs.isFavoritesInitialized()) {
            Set<String> activeCodes = loadActiveCodes();
            OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
            int order = 0;
            for (String code : DEFAULT_FAVORITES) {
                if (activeCodes.contains(code)) {
                    favoriteRepository.save(UserFavoriteCurrency.builder()
                            .id(new UserCurrencyId(userKeycloakId, code))
                            .sortOrder(order++)
                            .createdAt(now)
                            .build());
                }
            }
            prefs.setFavoritesInitialized(true);
            prefs.setUpdatedAt(now);
            preferencesRepository.save(prefs);
        }
        return loadFavoriteCodes(userKeycloakId);
    }

    @Override
    @Transactional
    public List<String> addFavorite(String userKeycloakId, String currencyCode) {
        String code = normalizeAndValidateActive(currencyCode);
        getFavorites(userKeycloakId);

        List<String> current = loadFavoriteCodes(userKeycloakId);
        if (!current.contains(code)) {
            favoriteRepository.save(UserFavoriteCurrency.builder()
                    .id(new UserCurrencyId(userKeycloakId, code))
                    .sortOrder(current.size())
                    .createdAt(OffsetDateTime.now(ZoneOffset.UTC))
                    .build());
        }
        return loadFavoriteCodes(userKeycloakId);
    }

    @Override
    @Transactional
    public List<String> removeFavorite(String userKeycloakId, String currencyCode) {
        String code = normalizeCode(currencyCode);
        if (code == null) {
            throw new BusinessValidationException("Некорректный код валюты");
        }
        getFavorites(userKeycloakId);
        favoriteRepository.deleteByIdUserKeycloakIdAndIdCurrencyCode(userKeycloakId, code);
        return loadFavoriteCodes(userKeycloakId);
    }

    @Override
    @Transactional
    public List<String> replaceFavorites(String userKeycloakId, List<String> currencyCodes) {
        UserCurrencyPreferences prefs = ensurePreferences(userKeycloakId);
        Set<String> activeCodes = loadActiveCodes();
        List<String> normalized = normalizeAndDeduplicate(currencyCodes, activeCodes);

        favoriteRepository.deleteByIdUserKeycloakId(userKeycloakId);
        favoriteRepository.flush();

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        for (int i = 0; i < normalized.size(); i++) {
            favoriteRepository.save(UserFavoriteCurrency.builder()
                    .id(new UserCurrencyId(userKeycloakId, normalized.get(i)))
                    .sortOrder(i)
                    .createdAt(now)
                    .build());
        }

        prefs.setFavoritesInitialized(true);
        prefs.setUpdatedAt(now);
        preferencesRepository.save(prefs);
        return normalized;
    }

    @Override
    @Transactional
    public List<String> getConverterCurrencies(String userKeycloakId, String mainCurrency) {
        UserCurrencyPreferences prefs = ensurePreferences(userKeycloakId);
        if (!prefs.isConverterInitialized()) {
            initializeDefaultConverter(userKeycloakId, prefs, mainCurrency);
        }
        List<String> result = loadConverterCodes(userKeycloakId);
        if (result.isEmpty()) {
            initializeDefaultConverter(userKeycloakId, prefs, mainCurrency);
            result = loadConverterCodes(userKeycloakId);
        }
        return result;
    }

    @Override
    @Transactional
    public List<String> addConverterCurrency(String userKeycloakId, String currencyCode) {
        String code = normalizeAndValidateActive(currencyCode);
        List<String> current = getConverterCurrencies(userKeycloakId, null);
        if (current.contains(code)) {
            return current;
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        converterRepository.save(UserConverterCurrency.builder()
                .id(new UserCurrencyId(userKeycloakId, code))
                .sortOrder(current.size())
                .createdAt(now)
                .updatedAt(now)
                .build());
        return loadConverterCodes(userKeycloakId);
    }

    @Override
    @Transactional
    public List<String> removeConverterCurrency(String userKeycloakId, String currencyCode) {
        String code = normalizeCode(currencyCode);
        if (code == null) {
            throw new BusinessValidationException("Некорректный код валюты");
        }
        List<String> current = getConverterCurrencies(userKeycloakId, null);
        if (!current.contains(code)) {
            return current;
        }
        if (current.size() <= 1) {
            throw new BusinessValidationException("В конвертере должна оставаться хотя бы одна валюта");
        }
        List<String> next = current.stream()
                .filter(item -> !item.equals(code))
                .toList();
        saveConverterOrder(userKeycloakId, next);
        return next;
    }

    @Override
    @Transactional
    public List<String> reorderConverterCurrencies(String userKeycloakId, List<String> currencyCodes) {
        if (currencyCodes == null || currencyCodes.isEmpty()) {
            throw new BusinessValidationException("Список валют конвертера не может быть пустым");
        }
        UserCurrencyPreferences prefs = ensurePreferences(userKeycloakId);
        Set<String> activeCodes = loadActiveCodes();
        List<String> normalized = normalizeAndDeduplicate(currencyCodes, activeCodes);
        if (normalized.isEmpty()) {
            throw new BusinessValidationException("Список валют конвертера не может быть пустым");
        }

        saveConverterOrder(userKeycloakId, normalized);
        prefs.setConverterInitialized(true);
        prefs.setUpdatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        preferencesRepository.save(prefs);
        return normalized;
    }

    @Override
    @Transactional
    public void deleteAllUserData(String userKeycloakId) {
        favoriteRepository.deleteByIdUserKeycloakId(userKeycloakId);
        converterRepository.deleteByIdUserKeycloakId(userKeycloakId);
        preferencesRepository.deleteById(userKeycloakId);
        log.info("Очищены валютные настройки пользователя keycloakId={}", userKeycloakId);
    }

    private void initializeDefaultConverter(
            String userKeycloakId,
            UserCurrencyPreferences prefs,
            String mainCurrency
    ) {
        Set<String> activeCodes = loadActiveCodes();
        List<String> defaults = buildDefaultConverterList(mainCurrency, activeCodes);
        saveConverterOrder(userKeycloakId, defaults);
        prefs.setConverterInitialized(true);
        prefs.setUpdatedAt(OffsetDateTime.now(ZoneOffset.UTC));
        preferencesRepository.save(prefs);
    }

    private List<String> buildDefaultConverterList(String mainCurrency, Set<String> activeCodes) {
        LinkedHashSet<String> result = new LinkedHashSet<>();
        String normalizedMain = normalizeCode(mainCurrency);
        if (normalizedMain != null && activeCodes.contains(normalizedMain)) {
            result.add(normalizedMain);
        } else if (activeCodes.contains("BYN")) {
            result.add("BYN");
        }
        for (String fallback : DEFAULT_CONVERTER_FALLBACKS) {
            if (result.size() >= DEFAULT_CONVERTER_COUNT) {
                break;
            }
            if (activeCodes.contains(fallback)) {
                result.add(fallback);
            }
        }
        if (result.isEmpty() && !activeCodes.isEmpty()) {
            result.add(activeCodes.iterator().next());
        }
        return new ArrayList<>(result);
    }

    private void saveConverterOrder(String userKeycloakId, List<String> orderedCodes) {
        converterRepository.deleteByIdUserKeycloakId(userKeycloakId);
        converterRepository.flush();

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        for (int i = 0; i < orderedCodes.size(); i++) {
            converterRepository.save(UserConverterCurrency.builder()
                    .id(new UserCurrencyId(userKeycloakId, orderedCodes.get(i)))
                    .sortOrder(i)
                    .createdAt(now)
                    .updatedAt(now)
                    .build());
        }
    }

    private UserCurrencyPreferences ensurePreferences(String userKeycloakId) {
        preferencesRepository.insertIfAbsent(userKeycloakId);
        return preferencesRepository.findById(userKeycloakId)
                .orElseThrow(() -> new IllegalStateException("Не удалось инициализировать настройки валют пользователя"));
    }

    private List<String> loadFavoriteCodes(String userKeycloakId) {
        return favoriteRepository.findAllByIdUserKeycloakIdOrderBySortOrderAscCreatedAtAsc(userKeycloakId).stream()
                .map(entry -> entry.getId().getCurrencyCode())
                .toList();
    }

    private List<String> loadConverterCodes(String userKeycloakId) {
        return converterRepository.findAllByIdUserKeycloakIdOrderBySortOrderAsc(userKeycloakId).stream()
                .map(entry -> entry.getId().getCurrencyCode())
                .toList();
    }

    private Set<String> loadActiveCodes() {
        return currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc().stream()
                .map(Currency::getCode)
                .map(c -> c.toUpperCase(Locale.ROOT))
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private String normalizeAndValidateActive(String rawCode) {
        String code = normalizeCode(rawCode);
        if (code == null) {
            throw new BusinessValidationException("Некорректный код валюты");
        }
        currencyRepository.findByCodeAndIsActiveTrue(code)
                .orElseThrow(() -> new ResourceNotFoundException("Валюта не найдена: " + code));
        return code;
    }

    private List<String> normalizeAndDeduplicate(List<String> rawCodes, Set<String> activeCodes) {
        LinkedHashSet<String> unique = new LinkedHashSet<>();
        if (rawCodes == null) {
            return List.of();
        }
        for (String raw : rawCodes) {
            String code = normalizeCode(raw);
            if (code == null) {
                throw new BusinessValidationException("Некорректный код валюты");
            }
            if (!activeCodes.contains(code)) {
                throw new ResourceNotFoundException("Валюта не найдена: " + code);
            }
            unique.add(code);
        }
        return new ArrayList<>(unique);
    }

    private String normalizeCode(String rawCode) {
        if (rawCode == null) {
            return null;
        }
        String trimmed = rawCode.trim().toUpperCase(Locale.ROOT);
        return trimmed.isEmpty() ? null : trimmed;
    }
}

