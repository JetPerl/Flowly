package com.flowly.currency.repository;

import com.flowly.currency.model.entity.Currency;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CurrencyRepository extends JpaRepository<Currency, String> {

    List<Currency> findAllByIsActiveTrueOrderBySortOrderAscCodeAsc();

    Optional<Currency> findByCodeAndIsActiveTrue(String code);
}

