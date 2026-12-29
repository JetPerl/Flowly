--liquibase formatted SQL
--changeset flowly:2026-12-23-add-user-profile-fields

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS full_name  VARCHAR(100),
    ADD COLUMN IF NOT EXISTS birth_date DATE,
    ADD COLUMN IF NOT EXISTS gender     VARCHAR(16),
    ADD COLUMN IF NOT EXISTS country    VARCHAR(100),
    ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(512);

