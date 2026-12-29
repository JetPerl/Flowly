--liquibase formatted sql
--changeset flowly:2026-12-29-create-exchange-rates-tables

CREATE TABLE exchange_rates
(
    currency_code  VARCHAR(10) PRIMARY KEY REFERENCES currencies (code),
    base_currency  VARCHAR(10)    NOT NULL DEFAULT 'BYN',
    rate_to_base   NUMERIC(18, 8) NOT NULL,
    source         VARCHAR(32)    NOT NULL,
    effective_date DATE           NOT NULL,
    updated_at     TIMESTAMPTZ    NOT NULL DEFAULT now()
);

CREATE TABLE exchange_rate_history
(
    id             BIGSERIAL PRIMARY KEY,
    currency_code  VARCHAR(10)    NOT NULL REFERENCES currencies (code),
    base_currency  VARCHAR(10)    NOT NULL DEFAULT 'BYN',
    rate_to_base   NUMERIC(18, 8) NOT NULL,
    source         VARCHAR(32)    NOT NULL,
    effective_date DATE           NOT NULL,
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),
    CONSTRAINT uq_exchange_rate_history_currency_date UNIQUE (currency_code, effective_date)
);

CREATE INDEX idx_exchange_rate_history_date ON exchange_rate_history (effective_date);

