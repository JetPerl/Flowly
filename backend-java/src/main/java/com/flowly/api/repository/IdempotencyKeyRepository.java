package com.flowly.api.repository;

import com.flowly.api.model.entity.IdempotencyRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.OffsetDateTime;
import java.util.Optional;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyRecord, Long> {

    Optional<IdempotencyRecord> findByUserKeycloakIdAndIdempotencyKey(String userKeycloakId, String idempotencyKey);

    @Modifying
    @Query(value = """
            INSERT INTO idempotency_keys (
                user_keycloak_id, idempotency_key, request_path, request_hash, status, created_at, expires_at
            )
            VALUES (
                :userKeycloakId, :idempotencyKey, :requestPath, :requestHash, 'IN_PROGRESS', :createdAt, :expiresAt
            )
            ON CONFLICT (user_keycloak_id, idempotency_key) DO NOTHING
            """, nativeQuery = true)
    int insertInProgress(
            @Param("userKeycloakId") String userKeycloakId,
            @Param("idempotencyKey") String idempotencyKey,
            @Param("requestPath") String requestPath,
            @Param("requestHash") String requestHash,
            @Param("createdAt") OffsetDateTime createdAt,
            @Param("expiresAt") OffsetDateTime expiresAt
    );

    @Modifying
    @Query("""
            UPDATE IdempotencyRecord r
            SET r.status = 'COMPLETED',
                r.responseStatus = :responseStatus,
                r.responseBody = :responseBody
            WHERE r.userKeycloakId = :userKeycloakId
              AND r.idempotencyKey = :idempotencyKey
            """)
    int markCompleted(
            @Param("userKeycloakId") String userKeycloakId,
            @Param("idempotencyKey") String idempotencyKey,
            @Param("responseStatus") int responseStatus,
            @Param("responseBody") String responseBody
    );

    void deleteByUserKeycloakIdAndIdempotencyKey(String userKeycloakId, String idempotencyKey);

    void deleteByUserKeycloakId(String userKeycloakId);

    int deleteByExpiresAtBefore(OffsetDateTime cutoff);
}

