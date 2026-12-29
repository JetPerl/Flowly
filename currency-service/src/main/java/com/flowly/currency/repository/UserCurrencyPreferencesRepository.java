package com.flowly.currency.repository;

import com.flowly.currency.model.entity.UserCurrencyPreferences;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserCurrencyPreferencesRepository extends JpaRepository<UserCurrencyPreferences, String> {

    @Modifying
    @Query(value = """
            INSERT INTO user_currency_preferences (user_keycloak_id, favorites_initialized, converter_initialized, created_at, updated_at)
            VALUES (:userId, false, false, now(), now())
            ON CONFLICT (user_keycloak_id) DO NOTHING
            """, nativeQuery = true)
    void insertIfAbsent(@Param("userId") String userId);
}

