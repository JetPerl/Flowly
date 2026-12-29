package com.flowly.currency.service.impl;

import com.flowly.currency.client.NbrbRateClient;
import com.flowly.currency.client.OpenExchangeRateClient;
import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.model.dto.NbrbRateDto;
import com.flowly.currency.model.entity.ExchangeRate;
import com.flowly.currency.repository.CurrencyRepository;
import com.flowly.currency.repository.ExchangeRateHistoryRepository;
import com.flowly.currency.repository.ExchangeRateRepository;
import com.flowly.currency.service.RateService;
import com.flowly.currency.service.RateSyncService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Slf4j
@RequiredArgsConstructor
public class RateSyncServiceImpl implements RateSyncService {

    public static final String SOURCE_BASE = "BASE";
    public static final String SOURCE_NBRB_DAILY = "NBRB_DAILY";
    public static final String SOURCE_NBRB_MONTHLY = "NBRB_MONTHLY";
    public static final String SOURCE_OPEN_ER_API = "OPEN_ER_API";
    public static final String SOURCE_FIXED_PEG = "FIXED_PEG";

    private static final BigDecimal HRK_PER_EUR = new BigDecimal("7.53450");
    private static final int RATE_SCALE = 8;

    private final NbrbRateClient nbrbRateClient;
    private final OpenExchangeRateClient openExchangeRateClient;
    private final CurrencyRepository currencyRepository;
    private final ExchangeRateRepository exchangeRateRepository;
    private final ExchangeRateHistoryRepository exchangeRateHistoryRepository;
    private final RateService rateService;
    private final RatesProperties props;

    @Override
    @Scheduled(
            fixedRateString = "${app.rates.refresh-interval-ms:1200000}",
            initialDelayString = "${app.rates.initial-delay-ms:1200000}"
    )
    @Transactional
    public void syncRates() {
        Set<String> activeCodes = currencyRepository.findAllByIsActiveTrueOrderBySortOrderAscCodeAsc().stream()
                .map(c -> c.getCode().toUpperCase())
                .collect(Collectors.toSet());

        if (activeCodes.isEmpty()) {
            log.warn("Справочник активных валют пуст — синхронизация курсов пропущена");
            return;
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        Map<String, RateCandidate> candidates = new LinkedHashMap<>();
        candidates.put(props.baseCurrency(), new RateCandidate(BigDecimal.ONE.setScale(RATE_SCALE, RoundingMode.HALF_UP), SOURCE_BASE, today));

        collectNbrbRates(true, activeCodes, today, candidates);
        collectNbrbRates(false, activeCodes, today, candidates);
        collectOpenErApiRates(activeCodes, today, candidates);
        applyHrkFixedPegIfMissing(activeCodes, today, candidates);

        if (candidates.size() <= 1) {
            log.warn("Не удалось получить ни одного внешнего курса — сохраняем текущий кэш и данные в БД");
            return;
        }

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        Map<String, BigDecimal> cacheUpdate = new HashMap<>(candidates.size());

        for (Map.Entry<String, RateCandidate> entry : candidates.entrySet()) {
            String code = entry.getKey();
            RateCandidate candidate = entry.getValue();

            ExchangeRate entity = exchangeRateRepository.findById(code)
                    .orElseGet(() -> ExchangeRate.builder().currencyCode(code).build());
            entity.setBaseCurrency(props.baseCurrency());
            entity.setRateToBase(candidate.rateToBase());
            entity.setSource(candidate.source());
            entity.setEffectiveDate(candidate.effectiveDate());
            entity.setUpdatedAt(now);
            exchangeRateRepository.save(entity);

            exchangeRateHistoryRepository.upsertDailyRate(
                    code,
                    props.baseCurrency(),
                    candidate.rateToBase(),
                    candidate.source(),
                    candidate.effectiveDate()
            );

            cacheUpdate.put(code, candidate.rateToBase());
        }

        rateService.refreshCache(cacheUpdate, Instant.now());
        log.info("Курсы валют синхронизированы: {} из {} активных валют", candidates.size(), activeCodes.size());
    }

    private void collectNbrbRates(
            boolean daily,
            Set<String> activeCodes,
            LocalDate fallbackDate,
            Map<String, RateCandidate> candidates
    ) {
        String source = daily ? SOURCE_NBRB_DAILY : SOURCE_NBRB_MONTHLY;
        try {
            List<NbrbRateDto> rates = daily ? nbrbRateClient.fetchDailyRates() : nbrbRateClient.fetchMonthlyRates();
            int added = 0;
            for (NbrbRateDto dto : rates) {
                if (dto == null || dto.curAbbreviation() == null || dto.curScale() == null
                        || dto.curScale() <= 0 || dto.curOfficialRate() == null
                        || dto.curOfficialRate().compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                String code = dto.curAbbreviation().trim().toUpperCase();
                if (!activeCodes.contains(code) || candidates.containsKey(code)) {
                    continue;
                }
                BigDecimal ratePerUnit = dto.curOfficialRate()
                        .divide(BigDecimal.valueOf(dto.curScale()), RATE_SCALE, RoundingMode.HALF_UP);
                if (ratePerUnit.compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                LocalDate effectiveDate = parseNbrbDate(dto.date(), fallbackDate);
                candidates.put(code, new RateCandidate(ratePerUnit, source, effectiveDate));
                added++;
            }
            log.info("Источник {} обработан: добавлено {} курсов", source, added);
        } catch (Exception ex) {
            log.error("Ошибка загрузки курсов из {}: {}", source, ex.getMessage());
        }
    }

    private void collectOpenErApiRates(
            Set<String> activeCodes,
            LocalDate today,
            Map<String, RateCandidate> candidates
    ) {
        try {
            Map<String, BigDecimal> usdRates = openExchangeRateClient.fetchUsdBaseRates();
            if (usdRates.isEmpty()) {
                return;
            }
            BigDecimal usdToByn = candidates.containsKey("USD")
                    ? candidates.get("USD").rateToBase()
                    : usdRates.get(props.baseCurrency());
            if (usdToByn == null || usdToByn.compareTo(BigDecimal.ZERO) <= 0) {
                log.warn("Невозможно рассчитать курсы {}: отсутствует курс USD/{}", SOURCE_OPEN_ER_API, props.baseCurrency());
                return;
            }

            int added = 0;
            for (String code : activeCodes) {
                if (candidates.containsKey(code)) {
                    continue;
                }
                BigDecimal unitsPerUsd = usdRates.get(code);
                if (unitsPerUsd == null || unitsPerUsd.compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                BigDecimal rateToByn = usdToByn.divide(unitsPerUsd, RATE_SCALE, RoundingMode.HALF_UP);
                if (rateToByn.compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                candidates.put(code, new RateCandidate(rateToByn, SOURCE_OPEN_ER_API, today));
                added++;
            }
            log.info("Источник {} обработан: добавлено {} курсов", SOURCE_OPEN_ER_API, added);
        } catch (Exception ex) {
            log.error("Ошибка загрузки курсов из {}: {}", SOURCE_OPEN_ER_API, ex.getMessage());
        }
    }

    private void applyHrkFixedPegIfMissing(
            Set<String> activeCodes,
            LocalDate today,
            Map<String, RateCandidate> candidates
    ) {
        if (!activeCodes.contains("HRK") || candidates.containsKey("HRK")) {
            return;
        }
        RateCandidate eur = candidates.get("EUR");
        if (eur == null || eur.rateToBase().compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }
        BigDecimal hrkRate = eur.rateToBase().divide(HRK_PER_EUR, RATE_SCALE, RoundingMode.HALF_UP);
        candidates.put("HRK", new RateCandidate(hrkRate, SOURCE_FIXED_PEG, eur.effectiveDate() != null ? eur.effectiveDate() : today));
    }

    private LocalDate parseNbrbDate(String rawDate, LocalDate fallbackDate) {
        if (rawDate == null || rawDate.length() < 10) {
            return fallbackDate;
        }
        try {
            return LocalDate.parse(rawDate.substring(0, 10));
        } catch (Exception ignored) {
            return fallbackDate;
        }
    }

    private record RateCandidate(BigDecimal rateToBase, String source, LocalDate effectiveDate) {
    }
}
