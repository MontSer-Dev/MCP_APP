#!/usr/bin/env bash
# Creates separated database roles on first initialization (Plan V5, bloque C and decision D6).
# - app_user: application role; cannot read the identity schema.
# - identity_user: identity service role; owns the identity schema.
# - keycloak_user: owns a separate database for Keycloak (used from Part 7).
set -euo pipefail

: "${APP_DB_USER:?APP_DB_USER is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${IDENTITY_DB_USER:?IDENTITY_DB_USER is required}"
: "${IDENTITY_DB_PASSWORD:?IDENTITY_DB_PASSWORD is required}"
: "${KEYCLOAK_DB_USER:?KEYCLOAK_DB_USER is required}"
: "${KEYCLOAK_DB_PASSWORD:?KEYCLOAK_DB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_user="$APP_DB_USER" -v app_password="$APP_DB_PASSWORD" \
  -v identity_user="$IDENTITY_DB_USER" -v identity_password="$IDENTITY_DB_PASSWORD" \
  -v keycloak_user="$KEYCLOAK_DB_USER" -v keycloak_password="$KEYCLOAK_DB_PASSWORD" <<'SQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';
CREATE ROLE :"identity_user" LOGIN PASSWORD :'identity_password';
CREATE ROLE :"keycloak_user" LOGIN PASSWORD :'keycloak_password';

REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;

CREATE DATABASE mcp_app;
REVOKE ALL ON DATABASE mcp_app FROM PUBLIC;
GRANT CONNECT ON DATABASE mcp_app TO :"app_user", :"identity_user";

CREATE DATABASE keycloak OWNER :"keycloak_user";
REVOKE ALL ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE keycloak TO :"keycloak_user";

\connect mcp_app
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app AUTHORIZATION :"app_user";
CREATE SCHEMA identity AUTHORIZATION :"identity_user";
REVOKE ALL ON SCHEMA identity FROM PUBLIC;
SQL
