--liquibase formatted SQL
--changeset Ilya_Burnas:2026-12-22-cleanup-users-and-drop-user-sessions

ALTER TABLE accounts
    ALTER COLUMN currency TYPE VARCHAR(10) USING currency::text;

ALTER TABLE users
    ALTER COLUMN login TYPE VARCHAR(255);

ALTER TABLE users
    DROP COLUMN IF EXISTS role,
    DROP COLUMN IF EXISTS is_active;

DROP TABLE IF EXISTS user_sessions;

