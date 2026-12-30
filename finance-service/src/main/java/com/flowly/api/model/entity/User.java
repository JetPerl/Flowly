package com.flowly.api.model.entity;

import com.flowly.api.model.enums.Gender;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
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
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDate;
import java.time.OffsetDateTime;

/**
 * Сущность пользователя системы.
 */

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    Integer id;

    @Column(name = "keycloak_id", unique = true, length = 64)
    String keycloakId;

    @Column(name = "login", nullable = false, unique = true)
    String email;

    @Column(name = "base_currency", length = 10)
    String baseCurrency;

    @Column(name = "full_name", length = 100)
    String fullName;

    @Column(name = "birth_date")
    LocalDate birthDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "gender", length = 16)
    Gender gender;

    @Column(name = "country", length = 100)
    String country;

    @Column(name = "avatar_url", length = 512)
    String avatarUrl;

    @Column(name = "tokens_revoked_before")
    OffsetDateTime tokensRevokedBefore;

    @Builder.Default
    @Column(name = "onboarding_completed", nullable = false)
    Boolean onboardingCompleted = false;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    OffsetDateTime createdAt;
}
