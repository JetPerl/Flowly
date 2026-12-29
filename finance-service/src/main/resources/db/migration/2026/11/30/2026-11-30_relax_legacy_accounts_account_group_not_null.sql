--liquibase formatted SQL
--changeset Ilya_Burnas:2026-11-30-relax-legacy-accounts-account-group-not-null

ALTER TABLE accounts
    ALTER COLUMN account_group DROP NOT NULL;
