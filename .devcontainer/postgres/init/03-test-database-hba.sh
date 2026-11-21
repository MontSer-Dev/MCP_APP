#!/usr/bin/env bash
# Permite entrar sin contraseña SOLO a la base de pruebas, SOLO con sus tres roles y SOLO desde las
# redes a las que está conectado PostgreSQL (samenet). Va al principio de pg_hba.conf porque gana la
# primera regla que coincide. La base real (mcp_app) sigue exigiendo contraseña.
set -euo pipefail
: "${PGDATA:?PGDATA is required}"
hba="$PGDATA/pg_hba.conf"
rule="host mcp_app_test test_migrator,test_app,test_identity samenet trust"
if ! grep -qxF "$rule" "$hba"; then
  { echo "# Parte 3: base de pruebas sin contraseña (ver 03-test-database-hba.sh)"; echo "$rule"; cat "$hba"; } > "$hba.new"
  # Conserva los permisos del original (rw------- ): sin esto, el nuevo quedaría legible para todos.
  chmod --reference="$hba" "$hba.new"
  mv "$hba.new" "$hba"
fi
psql -v ON_ERROR_STOP=1 --username "${POSTGRES_USER:-postgres}" --dbname postgres -c "SELECT pg_reload_conf();" >/dev/null
