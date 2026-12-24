package com.flowly.api.repository;

import com.flowly.api.model.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Integer> {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    Optional<User> findByKeycloakId(String keycloakId);

    @Query("SELECT u.tokensRevokedBefore FROM User u WHERE u.keycloakId = :keycloakId")
    Optional<OffsetDateTime> findTokensRevokedBeforeByKeycloakId(@Param("keycloakId") String keycloakId);

    @Modifying
    @Query(value = """
            INSERT INTO users (keycloak_id, login, base_currency)
            VALUES (:keycloakId, :email, :baseCurrency)
            ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("keycloakId") String keycloakId,
            @Param("email") String email,
            @Param("baseCurrency") String baseCurrency
    );
}
