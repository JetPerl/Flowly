--liquibase formatted SQL
--changeset Ilya_Burnas:2026-12-08-add-transfer-id-sequence

CREATE SEQUENCE IF NOT EXISTS transfer_id_seq START WITH 100000 INCREMENT BY 1;