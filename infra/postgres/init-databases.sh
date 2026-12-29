#!/bin/bash
set -euo pipefail

# Идемпотентная инициализация изолированных логических БД и ролей в одном инстансе PostgreSQL.
# Запускается автоматически при первом старте контейнера postgres.

create_role_and_db() {
    local db_name="$1"
    local db_user="$2"
    local db_password="$3"

    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
        DO \$\$
        BEGIN
            IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${db_user}') THEN
                EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', '${db_user}', '${db_password}');
            END IF;
        END
        \$\$;
EOSQL

    if ! psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT 1 FROM pg_database WHERE datname='${db_name}'" | grep -q 1; then
        psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
            -c "CREATE DATABASE \"${db_name}\" OWNER \"${db_user}\";"
    fi

    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "${db_name}" <<-EOSQL
        REVOKE ALL ON DATABASE "${db_name}" FROM PUBLIC;
        GRANT ALL PRIVILEGES ON DATABASE "${db_name}" TO "${db_user}";
        GRANT ALL ON SCHEMA public TO "${db_user}";
EOSQL
}

create_role_and_db "${POSTGRES_CORE_DB:-flowly_core}" "${POSTGRES_CORE_USER:-flowly_core}" "${POSTGRES_CORE_PASSWORD:-flowly_core_dev_pass}"
create_role_and_db "${POSTGRES_CURRENCY_DB:-flowly_currency}" "${POSTGRES_CURRENCY_USER:-flowly_currency}" "${POSTGRES_CURRENCY_PASSWORD:-flowly_currency_dev_pass}"
create_role_and_db "${POSTGRES_MEDIA_DB:-flowly_media}" "${POSTGRES_MEDIA_USER:-flowly_media}" "${POSTGRES_MEDIA_PASSWORD:-flowly_media_dev_pass}"
create_role_and_db "${POSTGRES_KEYCLOAK_DB:-keycloak}" "${POSTGRES_KEYCLOAK_USER:-keycloak}" "${POSTGRES_KEYCLOAK_PASSWORD:-keycloak_dev_pass}"

