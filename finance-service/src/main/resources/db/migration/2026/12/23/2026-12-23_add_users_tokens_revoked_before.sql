--liquibase formatted SQL
--changeset flowly:2026-12-23-add-users-tokens-revoked-before

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS tokens_revoked_before TIMESTAMP WITH TIME ZONE;

