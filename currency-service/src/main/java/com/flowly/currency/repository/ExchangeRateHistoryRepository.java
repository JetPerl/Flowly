package com.flowly.currency.repository;

import com.flowly.currency.model.entity.ExchangeRateHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface ExchangeRateHistoryRepository extends JpaRepository<ExchangeRateHistory, Long> {

    List<ExchangeRateHistory> findByCurrencyCodeAndEffectiveDateBetweenOrderByEffectiveDateAsc(
            String currencyCode,
            LocalDate startDate,
            LocalDate endDate
    );

    @Modifying
    @Transactional
    @Query(value = """
            INSERT INTO exchange_rate_history (currency_code, base_currency, rate_to_base, source, effective_date, created_at)
            VALUES (:code, :baseCurrency, :rate, :source, :effectiveDate, now())
            ON CONFLICT (currency_code, effective_date)
            DO UPDATE SET rate_to_base = EXCLUDED.rate_to_base, source = EXCLUDED.source
            """, nativeQuery = true)
    void upsertDailyRate(
            @Param("code") String code,
            @Param("baseCurrency") String baseCurrency,
            @Param("rate") BigDecimal rate,
            @Param("source") String source,
            @Param("effectiveDate") LocalDate effectiveDate
    );
}

