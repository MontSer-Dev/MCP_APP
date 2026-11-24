#!/usr/bin/env bash
# Roles de la base de producción local (Parte 8, C1; ADR-002; decisión D6). Se ejecuta una sola vez, al
# inicializar el volumen. Cuatro roles distintos, cada uno con su contraseña (scram-sha-256):
# - migrator_user: dueño del esquema app; solo lo usan las migraciones.
# - app_user: la aplicación; lee, inserta y actualiza en app, sin DELETE (las migraciones 004 y 005 lo
#   mantienen así) y sin acceso al esquema identity.
# - identity_user: dueño del esquema identity (tabla de correspondencias), que la aplicación no puede leer.
# - keycloak_user: dueño de su propia base de datos.
# Las contraseñas llegan por variables de entorno; nunca se escriben en ficheros ni en la salida.
set -euo pipefail

: "${APP_DB_USER:?APP_DB_USER is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${IDENTITY_DB_USER:?IDENTITY_DB_USER is required}"
: "${IDENTITY_DB_PASSWORD:?IDENTITY_DB_PASSWORD is required}"
: "${MIGRATOR_DB_USER:?MIGRATOR_DB_USER is required}"
: "${MIGRATOR_DB_PASSWORD:?MIGRATOR_DB_PASSWORD is required}"
: "${KEYCLOAK_DB_USER:?KEYCLOAK_DB_USER is required}"
: "${KEYCLOAK_DB_PASSWORD:?KEYCLOAK_DB_PASSWORD is required}"

# Los nombres van como argumentos; las contraseñas, no: en la línea de comandos se verían con `ps`. psql las
# lee directamente del entorno con \getenv.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_user="$APP_DB_USER" -v identity_user="$IDENTITY_DB_USER" \
  -v migrator_user="$MIGRATOR_DB_USER" -v keycloak_user="$KEYCLOAK_DB_USER" <<'SQL'
\getenv app_password APP_DB_PASSWORD
\getenv identity_password IDENTITY_DB_PASSWORD
\getenv migrator_password MIGRATOR_DB_PASSWORD
\getenv keycloak_password KEYCLOAK_DB_PASSWORD
SET password_encryption = 'scram-sha-256';
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';
CREATE ROLE :"identity_user" LOGIN PASSWORD :'identity_password';
CREATE ROLE :"migrator_user" LOGIN PASSWORD :'migrator_password';
CREATE ROLE :"keycloak_user" LOGIN PASSWORD :'keycloak_password';

REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;

CREATE DATABASE mcp_app;
REVOKE ALL ON DATABASE mcp_app FROM PUBLIC;
GRANT CONNECT ON DATABASE mcp_app TO :"app_user", :"identity_user", :"migrator_user";

CREATE DATABASE keycloak OWNER :"keycloak_user";
REVOKE ALL ON DATABASE keycloak FROM PUBLIC;
GRANT CONNECT ON DATABASE keycloak TO :"keycloak_user";

\connect mcp_app
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app AUTHORIZATION :"migrator_user";
GRANT USAGE ON SCHEMA app TO :"app_user";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator_user" IN SCHEMA app
  GRANT SELECT, INSERT, UPDATE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator_user" IN SCHEMA app
  GRANT USAGE, SELECT ON SEQUENCES TO :"app_user";
CREATE SCHEMA identity AUTHORIZATION :"identity_user";
REVOKE ALL ON SCHEMA identity FROM PUBLIC;
SQL
