--liquibase formatted sql
--changeset flowly:2026-12-29-create-media-files-table

CREATE TABLE media_files
(
    id                UUID PRIMARY KEY,
    owner_keycloak_id VARCHAR(64)  NOT NULL,
    category          VARCHAR(32)  NOT NULL,
    object_key        VARCHAR(255) NOT NULL UNIQUE,
    content_type      VARCHAR(64)  NOT NULL,
    size_bytes        BIGINT       NOT NULL,
    sha256            VARCHAR(64)  NOT NULL,
    status            VARCHAR(16)  NOT NULL DEFAULT 'PENDING',
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_media_files_owner ON media_files (owner_keycloak_id);
CREATE INDEX idx_media_files_status_created ON media_files (status, created_at);

