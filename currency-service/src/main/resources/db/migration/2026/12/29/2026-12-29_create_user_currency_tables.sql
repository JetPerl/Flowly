--liquibase formatted sql
--changeset flowly:2026-12-29-create-user-currency-tables

CREATE TABLE user_currency_preferences
(
    user_keycloak_id      VARCHAR(64) PRIMARY KEY,
    favorites_initialized BOOLEAN     NOT NULL DEFAULT FALSE,
    converter_initialized BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_favorite_currencies
(
    user_keycloak_id VARCHAR(64) NOT NULL,
    currency_code    VARCHAR(10) NOT NULL REFERENCES currencies (code),
    sort_order       INTEGER     NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_keycloak_id, currency_code)
);

CREATE INDEX idx_user_favorite_currencies_user_sort ON user_favorite_currencies (user_keycloak_id, sort_order);

CREATE TABLE user_converter_currencies
(
    user_keycloak_id VARCHAR(64) NOT NULL,
    currency_code    VARCHAR(10) NOT NULL REFERENCES currencies (code),
    sort_order       INTEGER     NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_keycloak_id, currency_code)
);

CREATE INDEX idx_user_converter_currencies_user_sort ON user_converter_currencies (user_keycloak_id, sort_order);

