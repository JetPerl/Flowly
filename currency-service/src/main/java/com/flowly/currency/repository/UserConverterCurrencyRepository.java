package com.flowly.currency.repository;

import com.flowly.currency.model.entity.UserConverterCurrency;
import com.flowly.currency.model.entity.UserCurrencyId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface UserConverterCurrencyRepository extends JpaRepository<UserConverterCurrency, UserCurrencyId> {

    List<UserConverterCurrency> findAllByIdUserKeycloakIdOrderBySortOrderAsc(String userKeycloakId);

    void deleteByIdUserKeycloakId(String userKeycloakId);
}

