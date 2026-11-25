#!/usr/bin/env bash
# Se ejecuta DENTRO del contenedor de ZAP (lo lanza scripts/pruebas/zap-api.sh). Parte 9, A1.
# - preparar.py crea la tarea de luis, escribe el OpenAPI y devuelve el token de pepe, que se guarda en una
#   variable y nunca se muestra. Las contraseñas se borran del entorno en cuanto ya no hacen falta.
# - Al salir, copia el registro interno de ZAP junto a los informes (fuera del repositorio; puede contener
#   el token de pepe, que es de un usuario ficticio y caduca en una hora).
set -euo pipefail

trap 'cp /home/zap/.ZAP/zap.log /zap/wrk/zap.log 2>/dev/null || true' EXIT

token=$(python3 -I /zap/plan/preparar.py)
unset PEPE_PASSWORD LUIS_PASSWORD
export ZAP_AUTH_HEADER_VALUE="Bearer $token"
export ZAP_AUTH_HEADER_SITE=localhost
unset token

zap-api-scan.py -t /zap/wrk/mcp-openapi.yaml -f openapi -a -I \
  -r api.html -J api.json -z "-configfile /zap/plan/zap.conf"
