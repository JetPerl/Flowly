package com.flowly.currency.repository;

import com.flowly.currency.model.entity.UserCurrencyId;
import com.flowly.currency.model.entity.UserFavoriteCurrency;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface UserFavoriteCurrencyRepository extends JpaRepository<UserFavoriteCurrency, UserCurrencyId> {

    List<UserFavoriteCurrency> findAllByIdUserKeycloakIdOrderBySortOrderAscCreatedAtAsc(String userKeycloakId);

    void deleteByIdUserKeycloakId(String userKeycloakId);

    void deleteByIdUserKeycloakIdAndIdCurrencyCode(String userKeycloakId, String currencyCode);
}

