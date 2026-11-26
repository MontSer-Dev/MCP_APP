#!/usr/bin/env bash
# Prueba de carga con k6 contra el ENTORNO DE PRUEBAS (Parte 9, A3; S2.5, S3.4). Nunca contra la producción
# local. Herramienta aprobada por el responsable: la imagen oficial de k6, fijada por digest.
# Escenarios (scripts/pruebas/carga/):
#   capacidad  escalones de 10 a 400 peticiones por segundo, 40 s cada uno (6 min como máximo); se
#              detiene al superar el 5 % de errores o 2 s de p95. Requiere el entorno arrancado CON
#              deploy/pruebas/docker-compose.zap.yml (límites subidos).
#   limites    comprueba los límites por minuto con los valores de producción (unos 15 s).
#   limite-diario  comprueba el cupo diario de escrituras (unos 11 minutos, casi todos de espera).
#              Los dos de límites requieren el contenedor app recién recreado SIN ese override, porque los
#              contadores están en memoria; recréalo también entre uno y otro.
# Requisitos: el cliente zap-pruebas creado (scripts/pruebas/crear-cliente-zap.sh).
# - k6 comparte la red del Caddy de pruebas: para él, https://localhost es ese Caddy. TLS se verifica
#   contra la raíz pública de la autoridad local de ese Caddy (SSL_CERT_FILE); nunca se desactiva.
# - Solo las contraseñas de pepe y luis entran en el contenedor de k6, como variables de entorno. Los
#   tokens se piden dentro de k6 y nunca se muestran.
# - Sin estadísticas de uso de k6 (--no-usage-report y K6_NO_USAGE_REPORT).
# - Los resultados quedan fuera del repositorio, en C:\mcp-app-pruebas\carga (<escenario>-<fecha>.json
#   y .txt).
# Uso (Git Bash en Windows, desde la raíz del repositorio):
#   bash scripts/pruebas/carga.sh capacidad|limites|limite-diario [/c/mcp-app-pruebas/.env.pruebas]
set -euo pipefail

proyecto=mcp-app-pruebas
escenario="${1:-}"
secretos="${2:-/c/mcp-app-pruebas/.env.pruebas}"
guion_dir=$(cd "$(dirname "$0")/carga" && pwd -W)
salida=C:/mcp-app-pruebas/carga
imagen=grafana/k6:2.3.0@sha256:2dd4756ec6e14e62778916e1eb850108e4b499304c02df56760fa0bdb0fba0b8

case "$escenario" in
  capacidad | limites | limite-diario) ;;
  *)
    echo "Uso: bash scripts/pruebas/carga.sh capacidad|limites|limite-diario [fichero de secretos de pruebas]" >&2
    exit 2
    ;;
esac
[ -f "$secretos" ] || { echo "No encuentro el fichero de secretos de pruebas." >&2; exit 1; }
mkdir -p /c/mcp-app-pruebas/carga
marca="${escenario}-$(date +%Y%m%d-%H%M%S)"
# Raíz pública (no secreta) de la autoridad local del Caddy de pruebas.
MSYS_NO_PATHCONV=1 docker cp -q "${proyecto}-caddy-1:/data/caddy/pki/authorities/local/root.crt" \
  "$salida/caddy-raiz.crt"

(
  # En una subshell: las variables del fichero no sobreviven a este bloque y solo dos entran en k6.
  set -a
  . "$secretos"
  set +a
  MSYS_NO_PATHCONV=1 docker run --rm --network "container:${proyecto}-caddy-1" \
    -e PEPE_PASSWORD -e LUIS_PASSWORD \
    -e K6_NO_USAGE_REPORT=true \
    -e SSL_CERT_FILE=/resultados/caddy-raiz.crt \
    -v "$guion_dir":/guion:ro -v "$salida":/resultados:rw \
    "$imagen" run --no-usage-report --no-color --quiet --summary-mode full \
    --summary-trend-stats "avg,min,med,p(90),p(95),p(99),max" \
    --summary-export "/resultados/${marca}.json" \
    "/guion/${escenario}.js"
) 2>&1 | tee "/c/mcp-app-pruebas/carga/${marca}.txt"
