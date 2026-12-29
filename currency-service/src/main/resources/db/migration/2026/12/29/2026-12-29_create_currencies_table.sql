--liquibase formatted sql
--changeset flowly:2026-12-29-create-currencies-table

CREATE TABLE currencies
(
    code           VARCHAR(10) PRIMARY KEY,
    name_ru        VARCHAR(100) NOT NULL,
    symbol         VARCHAR(16)  NOT NULL,
    decimal_digits SMALLINT     NOT NULL DEFAULT 2,
    country_code   VARCHAR(10),
    flag_emoji     VARCHAR(16),
    sort_order     INTEGER      NOT NULL DEFAULT 1000,
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_currencies_active_sort ON currencies (is_active, sort_order, code);

