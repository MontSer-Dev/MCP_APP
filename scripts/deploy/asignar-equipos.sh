#!/usr/bin/env bash
# Asocia técnicos con su responsable (o cierra una asociación) en un entorno local, FUERA del chat (D15: no hay
# herramienta MCP para esto). Recibe NOMBRES de usuario de Keycloak, busca su identificador (`sub`) con el
# administrador de arranque del propio contenedor de Keycloak (las credenciales no salen de él) y lanza el comando
# `equipos` del perfil `operaciones` (src/admin/teams-cli.ts), que registra a las personas y aplica las reglas de
# equipos. No imprime contraseñas ni lee los ficheros de secretos: Docker Compose los lee con --env-file.
#
# Uso (Git Bash en Windows, con el entorno arrancado). El entorno es obligatorio y explícito:
#   bash scripts/deploy/asignar-equipos.sh pruebas    asignar montse pepe luis --desde 2026-11-01
#   bash scripts/deploy/asignar-equipos.sh produccion asignar montse pepe luis --desde 2026-11-01
#   bash scripts/deploy/asignar-equipos.sh pruebas    cerrar  montse pepe --hasta 2026-12-01
# El primer nombre tras la orden es el responsable; los demás, sus técnicos («cerrar» admite un solo técnico).
set -euo pipefail

entorno="${1:-}"
orden="${2:-}"
case "$entorno" in
  pruebas) proyecto=mcp-app-pruebas; env_file='C:\mcp-app-pruebas\.env.pruebas' ;;
  produccion) proyecto=mcp-app-produccion; env_file='C:\mcp-app-produccion\.env.produccion' ;;
  *) echo "ERROR: el primer argumento es el entorno: pruebas o produccion." >&2; exit 2 ;;
esac
case "$orden" in
  asignar) opcion_fecha=--desde ;;
  cerrar) opcion_fecha=--hasta ;;
  *) echo "ERROR: la orden es asignar o cerrar." >&2; exit 2 ;;
esac
shift 2

usuarios=()
fecha=""
while [ $# -gt 0 ]; do
  case "$1" in
    "$opcion_fecha") fecha="${2:-}"; shift 2 ;;
    -*) echo "ERROR: opción desconocida: $1" >&2; exit 2 ;;
    *) usuarios+=("$1"); shift ;;
  esac
done
[ "${#usuarios[@]}" -ge 2 ] || { echo "ERROR: hacen falta un responsable y al menos un técnico." >&2; exit 2; }
[ -n "$fecha" ] || { echo "ERROR: falta $opcion_fecha AAAA-MM-DD." >&2; exit 2; }
for usuario in "${usuarios[@]}"; do
  case "$usuario" in
    *[!a-zA-Z0-9._-]*) echo "ERROR: nombre de usuario no válido." >&2; exit 2 ;;
  esac
done

# Nombre de usuario → sub, uno por línea («usuario sub»). Un usuario que no existe aborta con error.
lineas=$(MSYS_NO_PATHCONV=1 docker exec -i "${proyecto}-keycloak-1" bash -s -- "${usuarios[@]}" <<'KC'
set -euo pipefail
kc=/opt/keycloak/bin/kcadm.sh
cfg=/tmp/kcadm.config
trap 'rm -f "$cfg"' EXIT
"$kc" config credentials --config "$cfg" --server http://localhost:8080/auth --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null 2>&1
for usuario in "$@"; do
  sub=$("$kc" get users --config "$cfg" -r mcp-app -q "username=$usuario" -q exact=true --fields id --format csv --noquotes)
  [ -n "$sub" ] || { echo "ERROR: no existe el usuario $usuario en Keycloak." >&2; exit 3; }
  echo "$usuario $sub"
done
KC
)

responsable_sub=$(printf '%s\n' "$lineas" | sed -n '1p' | cut -d' ' -f2)
args=("$orden" --responsable "$responsable_sub")
while read -r _usuario sub; do
  args+=(--tecnico "$sub")
done < <(printf '%s\n' "$lineas" | sed '1d')
args+=("$opcion_fecha" "$fecha")

MSYS_NO_PATHCONV=1 docker compose -p "$proyecto" --env-file "$env_file" -f deploy/docker-compose.yml \
  --profile operaciones run --rm equipos "${args[@]}"
