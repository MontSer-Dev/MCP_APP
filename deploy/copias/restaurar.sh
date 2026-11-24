#!/usr/bin/env bash
# Prueba de restauración (Parte 8, C3; ALIAS-007 y PRIV-002; decisión L17). Se ejecuta dentro del servicio
# `restaurar`, con la clave privada montada solo para esto y la frase de paso escrita por el responsable:
#   docker compose --env-file <secretos> -f deploy/docker-compose.yml --profile operaciones run --rm restaurar <fecha>
# donde <fecha> es la de una copia (por ejemplo 20261124T090000Z).
# 1. Comprueba el resumen SHA-256 de la copia de mcp_app y la descifra (gpg falla si está manipulada).
# 2. La restaura en una base APARTE (mcp_app_restaurada), nunca encima de la de producción.
# 3. Compara con la base en uso: las mismas identidades, los mismos alias y el mismo número de tareas
#    (también borradas). Si algo difiere, termina con error.
# 4. Borra la base restaurada al terminar.
set -euo pipefail

: "${PGHOST:?falta PGHOST}"
: "${PGUSER:?falta PGUSER}"
: "${PGPASSWORD:?falta PGPASSWORD}"
fecha="${1:?indica la fecha de la copia, por ejemplo 20261124T090000Z}"
[[ "$fecha" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || { echo "Fecha no válida." >&2; exit 1; }
fichero="mcp_app-$fecha.dump.gpg"
copias=/copias
privada=/clave-privada/copias-privada.asc
restaurada=mcp_app_restaurada

[ -f "$copias/$fichero" ] || { echo "No existe la copia $fichero." >&2; exit 1; }
[ -f "$privada" ] || { echo "Falta la clave privada ($privada)." >&2; exit 1; }

GNUPGHOME=$(mktemp -d)
export GNUPGHOME
descifrada="$(mktemp -d)/mcp_app.dump"
limpiar() {
  rm -rf "$GNUPGHOME" "$(dirname "$descifrada")"
  psql --quiet --dbname=postgres -c "DROP DATABASE IF EXISTS $restaurada" >/dev/null 2>&1 || true
}
trap limpiar EXIT

echo "1. Resumen SHA-256 de la copia:"
(cd "$copias" && sha256sum --check "$fichero.sha256")

echo "2. Descifrando (gpg pedirá la frase de paso de la clave privada):"
gpg --batch --quiet --import "$privada"
gpg --pinentry-mode loopback --quiet --decrypt --output "$descifrada" "$copias/$fichero"

echo "3. Restaurando en la base aparte $restaurada:"
psql --quiet --dbname=postgres -c "DROP DATABASE IF EXISTS $restaurada" >/dev/null
psql --quiet --dbname=postgres -c "CREATE DATABASE $restaurada" >/dev/null
pg_restore --no-owner --no-acl --exit-on-error --dbname="$restaurada" "$descifrada"

echo "4. Comparando con la base en uso (ALIAS-007):"
huella() {
  psql --tuples-only --no-align --dbname="$1" -c "$2" | sha256sum | cut -d' ' -f1
}
fallos=0
comparar() {
  local nombre="$1" consulta="$2" original restaurado
  original=$(huella mcp_app "$consulta")
  restaurado=$(huella "$restaurada" "$consulta")
  if [ "$original" = "$restaurado" ]; then
    echo "   $nombre: iguales"
  else
    echo "   $nombre: DISTINTOS"
    fallos=$((fallos + 1))
  fi
}
comparar "identidades (emisor, sub, identificador interno)" \
  "SELECT issuer, subject, tecnico_id FROM identity.identities ORDER BY issuer, subject"
comparar "alias de los técnicos" "SELECT tecnico_id, alias FROM app.users ORDER BY tecnico_id"
comparar "tareas (incluidas las borradas)" \
  "SELECT id, owner_id, deleted_at IS NOT NULL FROM app.tasks ORDER BY id"

if [ "$fallos" -ne 0 ]; then
  echo "La restauración NO coincide con la base en uso." >&2
  exit 1
fi
echo "Restauración correcta: ningún alias ni identidad reasignados."
