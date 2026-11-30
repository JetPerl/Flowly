--liquibase formatted SQL
--changeset Ilya_Burnas:2026-11-30-drop-legacy-accounts-account-group-column

ALTER TABLE accounts
    DROP COLUMN IF EXISTS account_group;