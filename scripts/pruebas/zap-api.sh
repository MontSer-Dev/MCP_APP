#!/usr/bin/env bash
# Análisis de API de ZAP contra el ENTORNO DE PRUEBAS (Parte 9, A1). Nunca contra la producción local.
# Requisitos: el entorno de pruebas arrancado con deploy/pruebas/docker-compose.zap.yml y el cliente
# zap-pruebas creado (scripts/pruebas/crear-cliente-zap.sh).
# - ZAP comparte la red del Caddy de pruebas: para él, https://localhost es ese Caddy.
# - Solo las contraseñas de pepe y luis entran en el contenedor de ZAP, como variables de entorno. El token
#   de pepe se captura en una variable y nunca se muestra.
# - Los informes quedan fuera del repositorio, en C:\mcp-app-pruebas\zap (api.html y api.json).
# Uso (Git Bash en Windows, desde la raíz del repositorio):
#   bash scripts/pruebas/zap-api.sh [/c/mcp-app-pruebas/.env.pruebas]
set -euo pipefail

proyecto=mcp-app-pruebas
secretos="${1:-/c/mcp-app-pruebas/.env.pruebas}"
plan_dir=$(cd "$(dirname "$0")/zap" && pwd -W)
salida=C:/mcp-app-pruebas/zap
imagen=ghcr.io/zaproxy/zaproxy@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af

[ -f "$secretos" ] || { echo "No encuentro el fichero de secretos de pruebas." >&2; exit 1; }
mkdir -p /c/mcp-app-pruebas/zap
# Raíz pública (no secreta) de la autoridad local del Caddy de pruebas: preparar.py verifica TLS con ella.
MSYS_NO_PATHCONV=1 docker cp -q "${proyecto}-caddy-1:/data/caddy/pki/authorities/local/root.crt" \
  "$salida/caddy-raiz.crt"

(
  # En una subshell: las variables del fichero no sobreviven a este bloque y solo dos entran en ZAP.
  set -a
  . "$secretos"
  set +a
  MSYS_NO_PATHCONV=1 docker run --rm --network "container:${proyecto}-caddy-1" \
    -e PEPE_PASSWORD -e LUIS_PASSWORD \
    -v "$plan_dir":/zap/plan:ro -v "$salida":/zap/wrk:rw \
    --entrypoint bash "$imagen" /zap/plan/analizar.sh
)
