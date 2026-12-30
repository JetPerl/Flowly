--liquibase formatted SQL
--changeset flowly:2026-12-30-add-users-onboarding-completed

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE users
    ALTER COLUMN onboarding_completed SET DEFAULT FALSE;

