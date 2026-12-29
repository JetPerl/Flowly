package com.flowly.currency.model.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.OffsetDateTime;

@Entity
@Table(name = "user_currency_preferences")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserCurrencyPreferences {

    @Id
    @Column(name = "user_keycloak_id", length = 64)
    private String userKeycloakId;

    @Column(name = "favorites_initialized", nullable = false)
    private boolean favoritesInitialized;

    @Column(name = "converter_initialized", nullable = false)
    private boolean converterInitialized;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;
}

