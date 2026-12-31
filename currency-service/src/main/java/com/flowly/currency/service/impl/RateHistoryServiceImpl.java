package com.flowly.currency.service.impl;

import com.flowly.currency.client.NbrbRateClient;
import com.flowly.currency.config.RatesProperties;
import com.flowly.currency.exception.BusinessValidationException;
import com.flowly.currency.model.dto.NbrbRateDto;
import com.flowly.currency.model.dto.NbrbRateDynamicDto;
import com.flowly.currency.model.entity.ExchangeRateHistory;
import com.flowly.currency.model.response.RateHistoryPointResponse;
import com.flowly.currency.model.response.RateHistoryResponse;
import com.flowly.currency.repository.ExchangeRateHistoryRepository;
import com.flowly.currency.service.RateHistoryService;
import com.flowly.currency.service.RateService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

@Service
@Slf4j
@RequiredArgsConstructor
public class RateHistoryServiceImpl implements RateHistoryService {

    private static final int RATE_SCALE = 8;
    private static final Duration CACHE_TTL = Duration.ofMinutes(15);
    private static final Duration METADATA_TTL = Duration.ofHours(12);
    private static final String SOURCE_NBRB_DYNAMICS = "NBRB_DYNAMICS";

    private final NbrbRateClient nbrbRateClient;
    private final ExchangeRateHistoryRepository exchangeRateHistoryRepository;
    private final RateService rateService;
    private final RatesProperties props;

    private final Map<String, CachedHistory> responseCache = new ConcurrentHashMap<>();
    private final Map<String, NbrbCurrencyMeta> nbrbMetaCache = new ConcurrentHashMap<>();
    private volatile Instant nbrbMetaUpdatedAt = Instant.EPOCH;

    @Override
    public RateHistoryResponse getRateHistory(String from, String to, String period) {
        String normalizedFrom = normalizeCurrency(from, "from");
        String normalizedTo = normalizeCurrency(to, "to");
        PeriodSpec spec = resolvePeriod(period);
        String cacheKey = normalizedFrom + ":" + normalizedTo + ":" + spec.key();

        CachedHistory cached = responseCache.get(cacheKey);
        Instant now = Instant.now();
        if (cached != null && now.isBefore(cached.expiresAt())) {
            return cached.response();
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate startDate = today.minusDays(spec.days());
        String baseCurrency = props.baseCurrency();

        List<RateHistoryPointResponse> points;
        if (normalizedFrom.equals(normalizedTo)) {
            points = buildConstantSeries(startDate, today, 1.0);
        } else {
            Map<String, BigDecimal> liveRates = rateService.getRatesDecimalMap();
            NavigableMap<LocalDate, BigDecimal> fromSeries =
                    loadSeriesToBase(normalizedFrom, baseCurrency, startDate, today, spec.minExpectedPoints(), liveRates);
            NavigableMap<LocalDate, BigDecimal> toSeries =
                    loadSeriesToBase(normalizedTo, baseCurrency, startDate, today, spec.minExpectedPoints(), liveRates);

            points = alignCrossRateSeries(fromSeries, toSeries, startDate, today);
        }

        RateHistoryResponse response = buildResponse(normalizedFrom, normalizedTo, spec.key(), points);
        responseCache.put(cacheKey, new CachedHistory(response, now.plus(CACHE_TTL)));
        return response;
    }

    private NavigableMap<LocalDate, BigDecimal> loadSeriesToBase(
            String currencyCode,
            String baseCurrency,
            LocalDate startDate,
            LocalDate endDate,
            int minExpectedPoints,
            Map<String, BigDecimal> liveRates
    ) {
        NavigableMap<LocalDate, BigDecimal> series = new TreeMap<>();
        if (currencyCode.equals(baseCurrency)) {
            series.put(startDate, BigDecimal.ONE);
            series.put(endDate, BigDecimal.ONE);
            return series;
        }

        List<ExchangeRateHistory> stored =
                exchangeRateHistoryRepository.findByCurrencyCodeAndEffectiveDateBetweenOrderByEffectiveDateAsc(
                        currencyCode, startDate, endDate
                );
        for (ExchangeRateHistory row : stored) {
            if (row.getEffectiveDate() != null && row.getRateToBase() != null
                    && row.getRateToBase().compareTo(BigDecimal.ZERO) > 0) {
                series.put(row.getEffectiveDate(), row.getRateToBase());
            }
        }

        if (series.size() < minExpectedPoints) {
            backfillFromNbrb(currencyCode, baseCurrency, startDate, endDate, series);
        }

        BigDecimal liveRate = liveRates != null ? liveRates.get(currencyCode) : null;
        if (liveRate != null && liveRate.compareTo(BigDecimal.ZERO) > 0) {
            series.put(endDate, liveRate);
        }

        return series;
    }

    private void backfillFromNbrb(
            String currencyCode,
            String baseCurrency,
            LocalDate startDate,
            LocalDate endDate,
            NavigableMap<LocalDate, BigDecimal> series
    ) {
        ensureNbrbMetadataLoaded();
        NbrbCurrencyMeta meta = nbrbMetaCache.get(currencyCode);
        if (meta == null || meta.curId() <= 0 || meta.curScale() <= 0) {
            return;
        }

        try {
            List<NbrbRateDynamicDto> dynamics = nbrbRateClient.fetchDynamics(meta.curId(), startDate, endDate);
            if (dynamics == null || dynamics.isEmpty()) {
                return;
            }
            BigDecimal scale = BigDecimal.valueOf(meta.curScale());
            for (NbrbRateDynamicDto dto : dynamics) {
                if (dto == null || dto.date() == null || dto.date().length() < 10
                        || dto.curOfficialRate() == null
                        || dto.curOfficialRate().compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                LocalDate effectiveDate;
                try {
                    effectiveDate = LocalDate.parse(dto.date().substring(0, 10));
                } catch (Exception ignored) {
                    continue;
                }
                BigDecimal ratePerUnit = dto.curOfficialRate().divide(scale, RATE_SCALE, RoundingMode.HALF_UP);
                if (ratePerUnit.compareTo(BigDecimal.ZERO) <= 0) {
                    continue;
                }
                series.put(effectiveDate, ratePerUnit);
                try {
                    exchangeRateHistoryRepository.upsertDailyRate(
                            currencyCode,
                            baseCurrency,
                            ratePerUnit,
                            SOURCE_NBRB_DYNAMICS,
                            effectiveDate
                    );
                } catch (Exception dbEx) {
                    log.debug("Не удалось сохранить исторический курс {} на {}: {}",
                            currencyCode, effectiveDate, dbEx.getMessage());
                }
            }
        } catch (Exception ex) {
            log.warn("Не удалось загрузить динамику НБРБ для {} ({}..{}): {}",
                    currencyCode, startDate, endDate, ex.getMessage());
        }
    }

    private void ensureNbrbMetadataLoaded() {
        Instant now = Instant.now();
        if (!nbrbMetaCache.isEmpty() && now.isBefore(nbrbMetaUpdatedAt.plus(METADATA_TTL))) {
            return;
        }
        synchronized (this) {
            if (!nbrbMetaCache.isEmpty() && now.isBefore(nbrbMetaUpdatedAt.plus(METADATA_TTL))) {
                return;
            }
            loadNbrbMetaList(true);
            loadNbrbMetaList(false);
            if (!nbrbMetaCache.isEmpty()) {
                nbrbMetaUpdatedAt = now;
            }
        }
    }

    private void loadNbrbMetaList(boolean daily) {
        try {
            List<NbrbRateDto> list = daily ? nbrbRateClient.fetchDailyRates() : nbrbRateClient.fetchMonthlyRates();
            if (list == null) {
                return;
            }
            for (NbrbRateDto dto : list) {
                if (dto == null || dto.curAbbreviation() == null || dto.curId() == null
                        || dto.curScale() == null || dto.curScale() <= 0) {
                    continue;
                }
                String code = dto.curAbbreviation().trim().toUpperCase(Locale.ROOT);
                nbrbMetaCache.putIfAbsent(code, new NbrbCurrencyMeta(dto.curId(), dto.curScale()));
            }
        } catch (Exception ex) {
            log.warn("Не удалось загрузить метаданные НБРБ (daily={}): {}", daily, ex.getMessage());
        }
    }

    private List<RateHistoryPointResponse> alignCrossRateSeries(
            NavigableMap<LocalDate, BigDecimal> fromSeries,
            NavigableMap<LocalDate, BigDecimal> toSeries,
            LocalDate startDate,
            LocalDate endDate
    ) {
        if (fromSeries.isEmpty() || toSeries.isEmpty()) {
            return List.of();
        }

        List<RateHistoryPointResponse> points = new ArrayList<>();
        BigDecimal firstFrom = fromSeries.firstEntry().getValue();
        BigDecimal firstTo = toSeries.firstEntry().getValue();
        BigDecimal lastFrom = null;
        BigDecimal lastTo = null;

        LocalDate cursor = startDate;
        while (!cursor.isAfter(endDate)) {
            BigDecimal candidateFrom = fromSeries.get(cursor);
            BigDecimal candidateTo = toSeries.get(cursor);
            if (candidateFrom != null && candidateFrom.compareTo(BigDecimal.ZERO) > 0) {
                lastFrom = candidateFrom;
            }
            if (candidateTo != null && candidateTo.compareTo(BigDecimal.ZERO) > 0) {
                lastTo = candidateTo;
            }
            BigDecimal effectiveFrom = lastFrom != null ? lastFrom : firstFrom;
            BigDecimal effectiveTo = lastTo != null ? lastTo : firstTo;
            if (effectiveFrom != null && effectiveTo != null && effectiveTo.compareTo(BigDecimal.ZERO) > 0) {
                double crossRate = effectiveFrom.divide(effectiveTo, RATE_SCALE, RoundingMode.HALF_UP).doubleValue();
                points.add(new RateHistoryPointResponse(cursor.toString(), crossRate));
            }
            cursor = cursor.plusDays(1);
        }

        return points;
    }

    private List<RateHistoryPointResponse> buildConstantSeries(LocalDate startDate, LocalDate endDate, double rate) {
        List<RateHistoryPointResponse> points = new ArrayList<>();
        LocalDate cursor = startDate;
        while (!cursor.isAfter(endDate)) {
            points.add(new RateHistoryPointResponse(cursor.toString(), rate));
            cursor = cursor.plusDays(1);
        }
        return points;
    }

    private RateHistoryResponse buildResponse(
            String from,
            String to,
            String period,
            List<RateHistoryPointResponse> points
    ) {
        if (points.isEmpty()) {
            return new RateHistoryResponse(from, to, period, 0, 0, 0, 0, 0, 0, List.of());
        }
        double startRate = points.get(0).rate();
        double currentRate = points.get(points.size() - 1).rate();
        double minRate = startRate;
        double maxRate = startRate;
        for (RateHistoryPointResponse p : points) {
            if (p.rate() < minRate) minRate = p.rate();
            if (p.rate() > maxRate) maxRate = p.rate();
        }
        double changeAbsolute = currentRate - startRate;
        double changePercent = startRate > 0 ? (changeAbsolute / startRate) * 100.0 : 0.0;

        return new RateHistoryResponse(
                from,
                to,
                period,
                currentRate,
                startRate,
                minRate,
                maxRate,
                changeAbsolute,
                changePercent,
                points
        );
    }

    private String normalizeCurrency(String raw, String paramName) {
        if (raw == null || raw.isBlank()) {
            throw new BusinessValidationException("Не указана валюта в параметре: " + paramName);
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT);
        if (normalized.length() > 10) {
            throw new BusinessValidationException("Некорректный код валюты: " + raw);
        }
        return normalized;
    }

    private PeriodSpec resolvePeriod(String rawPeriod) {
        String normalized = rawPeriod == null ? "1m" : rawPeriod.trim().toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "1w" -> new PeriodSpec("1w", 7, 5);
            case "6m" -> new PeriodSpec("6m", 180, 60);
            case "1y" -> new PeriodSpec("1y", 365, 150);
            default -> new PeriodSpec("1m", 30, 15);
        };
    }

    private record PeriodSpec(String key, int days, int minExpectedPoints) {
    }

    private record NbrbCurrencyMeta(int curId, int curScale) {
    }

    private record CachedHistory(RateHistoryResponse response, Instant expiresAt) {
    }
}

