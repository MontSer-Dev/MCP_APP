#!/usr/bin/env bash
# Copia de seguridad cifrada (Parte 8, C3; decisión L17). Se ejecuta dentro del servicio `copia` (imagen de
# PostgreSQL, que trae pg_dump y gpg):
#   docker compose --env-file <secretos> -f deploy/docker-compose.yml --profile operaciones run --rm copia
# - Copia las dos bases: mcp_app (tareas, auditoría e identidades) y keycloak (usuarios del realm).
# - Cifra cada copia con la CLAVE PÚBLICA: en el servidor nunca está la clave para descifrar (la privada se
#   guarda fuera y solo hace falta para restaurar). gpg autentica el cifrado: una copia manipulada no se
#   descifra.
# - Junto a cada copia, su resumen SHA-256. Se conservan las COPIAS_CONSERVAR últimas de cada base (7).
# - Nada a medias: si algo falla, se borra el fichero parcial y el comando termina con error.
set -euo pipefail

: "${PGHOST:?falta PGHOST}"
: "${PGUSER:?falta PGUSER}"
: "${PGPASSWORD:?falta PGPASSWORD}"
destino=/copias
clave=/claves/copias-publica.asc
conservar="${COPIAS_CONSERVAR:-7}"

[ -f "$clave" ] || { echo "Falta la clave pública de las copias ($clave)." >&2; exit 1; }
[ -d "$destino" ] && [ -w "$destino" ] || { echo "No se puede escribir en $destino." >&2; exit 1; }

GNUPGHOME=$(mktemp -d)
export GNUPGHOME
parcial=""
limpiar() {
  [ -n "$parcial" ] && rm -f "$parcial"
  rm -rf "$GNUPGHOME"
}
trap limpiar EXIT

fecha=$(date -u +%Y%m%dT%H%M%SZ)
for base in mcp_app keycloak; do
  fichero="$base-$fecha.dump.gpg"
  parcial="$destino/$fichero.parcial"
  pg_dump --format=custom --dbname="$base" |
    gpg --batch --quiet --yes --trust-model always --recipient-file "$clave" \
      --encrypt --output "$parcial"
  mv "$parcial" "$destino/$fichero"
  parcial=""
  (cd "$destino" && sha256sum "$fichero" > "$fichero.sha256")
  echo "Copia creada: $fichero"
done

# Rotación: de cada base, solo las más recientes.
for base in mcp_app keycloak; do
  find "$destino" -maxdepth 1 -name "$base-*.dump.gpg" -printf '%f\n' | sort -r |
    tail -n +"$((conservar + 1))" | while read -r antigua; do
      rm -f "$destino/$antigua" "$destino/$antigua.sha256"
      echo "Copia antigua borrada: $antigua"
    done
done
