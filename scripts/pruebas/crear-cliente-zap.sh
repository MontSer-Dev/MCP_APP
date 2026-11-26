#!/usr/bin/env bash
# Crea el cliente zap-pruebas en el Keycloak del ENTORNO DE PRUEBAS (Parte 9, A1; decisión L4). Nunca en la
# producción local: el realm versionado (deploy/keycloak/realm-mcp-app.json) no cambia.
# - Cliente público que solo admite el flujo de contraseña, para que ZAP obtenga un token de un usuario
#   ficticio sin navegador. Tokens de una hora, para que el análisis no se quede sin sesión a mitad.
# - Usa el administrador de arranque del propio contenedor: sus credenciales no salen de él.
# - Si el cliente ya existe, no hace nada.
# Uso (Git Bash en Windows, con el entorno de pruebas arrancado):
#   bash scripts/pruebas/crear-cliente-zap.sh
set -euo pipefail

proyecto=mcp-app-pruebas

docker exec -i "${proyecto}-keycloak-1" bash -s <<'KC'
set -euo pipefail
kc=/opt/keycloak/bin/kcadm.sh
cfg=/tmp/kcadm.config
"$kc" config credentials --config "$cfg" --server http://localhost:8080/auth --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null 2>&1

id=$("$kc" get clients --config "$cfg" -r mcp-app -q clientId=zap-pruebas --fields id --format csv --noquotes)
if [ -n "$id" ]; then
  echo "El cliente zap-pruebas ya existe; solo se comprueban sus scopes."
else
  id=$("$kc" create clients --config "$cfg" -r mcp-app -i \
  -s clientId=zap-pruebas \
  -s 'name=ZAP (solo entorno de pruebas)' \
  -s enabled=true \
  -s protocol=openid-connect \
  -s publicClient=true \
  -s directAccessGrantsEnabled=true \
  -s standardFlowEnabled=false \
  -s implicitFlowEnabled=false \
  -s serviceAccountsEnabled=false \
  -s fullScopeAllowed=false \
  -s 'attributes."access.token.lifespan"=3600')
  echo "Cliente zap-pruebas creado en el entorno de pruebas."
fi

# La imagen de Keycloak no trae awk: se recorre el CSV (id,name) con bash. Los scopes de tareas llegan como
# opcionales (así los marca el realm) y Keycloak ignora en silencio un scope que ya es opcional: primero se
# quitan de opcionales y después se ponen por defecto.
while IFS=, read -r scope_id scope_name; do
  case "$scope_name" in
    basic | tareas:leer | tareas:escribir)
      "$kc" delete "clients/$id/optional-client-scopes/$scope_id" --config "$cfg" -r mcp-app >/dev/null 2>&1 || true
      "$kc" update "clients/$id/default-client-scopes/$scope_id" --config "$cfg" -r mcp-app >/dev/null
      echo "Scope por defecto: $scope_name"
      ;;
  esac
done < <("$kc" get client-scopes --config "$cfg" -r mcp-app --fields id,name --format csv --noquotes)

rm -f "$cfg"
KC
