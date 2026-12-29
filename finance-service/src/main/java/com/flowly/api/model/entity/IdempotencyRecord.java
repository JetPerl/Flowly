package com.flowly.api.model.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.experimental.FieldDefaults;

import java.time.OffsetDateTime;

@Entity
@Table(name = "idempotency_keys")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class IdempotencyRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    Long id;

    @Column(name = "user_keycloak_id", nullable = false, length = 64)
    String userKeycloakId;

    @Column(name = "idempotency_key", nullable = false, length = 64)
    String idempotencyKey;

    @Column(name = "request_path", nullable = false, length = 128)
    String requestPath;

    @Column(name = "request_hash", nullable = false, length = 64)
    String requestHash;

    @Column(name = "status", nullable = false, length = 16)
    String status;

    @Column(name = "response_status")
    Integer responseStatus;

    @Column(name = "response_body", columnDefinition = "TEXT")
    String responseBody;

    @Column(name = "created_at", nullable = false)
    OffsetDateTime createdAt;

    @Column(name = "expires_at", nullable = false)
    OffsetDateTime expiresAt;
}

