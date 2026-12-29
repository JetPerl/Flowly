--liquibase formatted sql
--changeset flowly:2026-12-29-drop-unused-legacy-tables

ALTER TABLE operations DROP CONSTRAINT IF EXISTS operations_asset_id_fkey;
ALTER TABLE operations DROP COLUMN IF EXISTS asset_id;

DROP TABLE IF EXISTS budgets;
DROP TABLE IF EXISTS goals;
DROP TABLE IF EXISTS crypto_assets;
DROP TABLE IF EXISTS merchants;
DROP TABLE IF EXISTS logs;

