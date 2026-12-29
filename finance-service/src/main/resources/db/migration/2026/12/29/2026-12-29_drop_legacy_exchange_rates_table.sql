--liquibase formatted sql
--changeset flowly:2026-12-29-drop-legacy-exchange-rates-table

DROP TABLE IF EXISTS exchange_rates;

