#!/usr/bin/env bash
# Alinea el Keycloak de la PRODUCCIÓN LOCAL (o de las pruebas, con KEYCLOAK_PROYECTO) con el realm versionado y crea los usuarios con rol que faltan.
# El realm de producción se creó ANTES de añadir los cuatro roles (commit a3643b1) y Keycloak solo importa el realm
# la primera vez, así que le faltaban los roles, su permiso para el cliente (el cliente usa fullScopeAllowed=false) y
# el rol tecnico de pepe y luis y el mapper `roles-de-realm` del scope `basic` (sin él el token no lleva
# realm_access.roles y la aplicación deniega todo). Este script lo corrige (idempotente) y después crea:
# marivi (administracion), elias (direccion) y montse (responsable).
# - Usa el administrador de arranque del propio contenedor (bloque kcadm de docs/runbooks/README.md): la contraseña
#   del administrador no sale de él ni se escribe en ningún sitio.
# - Genera una contraseña aleatoria por usuario DENTRO del contenedor y la entrega solo por la salida estándar,
#   que este script redirige a un fichero FUERA del repositorio. No se imprime en la terminal ni se pasa al asistente.
# - Idempotente: si el usuario existe, no se toca (ni su contraseña ni sus roles).
# - Los datos son sintéticos: correo `.invalid`, sin apellidos reales.
# Uso (Git Bash en Windows, con la producción local arrancada):
#   bash scripts/deploy/crear-usuarios-produccion.sh /c/mcp-app-produccion/usuarios-produccion.txt
# Después, abre ese fichero tú, en tu editor.
set -euo pipefail

salida="${1:?Falta la ruta del fichero de salida (fuera del repositorio).}"
raiz=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
carpeta=$(cd "$(dirname "$salida")" && pwd -P)

case "$carpeta/" in
  "$raiz"/*) echo "ERROR: el fichero de contraseñas no puede estar dentro del repositorio." >&2; exit 1 ;;
esac
[ ! -e "$salida" ] || { echo "ERROR: $salida ya existe; no se sobrescribe." >&2; exit 1; }

# Por defecto, la producción local; para el entorno de pruebas: KEYCLOAK_PROYECTO=mcp-app-pruebas (su realm tiene la
# misma deriva) y un fichero de salida bajo C:\mcp-app-pruebas, fuera del repositorio.
proyecto="${KEYCLOAK_PROYECTO:-mcp-app-produccion}"

umask 077
docker exec -i "${proyecto}-keycloak-1" bash -s >"$salida" <<'KC'
set -euo pipefail
kc=/opt/keycloak/bin/kcadm.sh
cfg=/tmp/kcadm.config
trap 'rm -f "$cfg"' EXIT
"$kc" config credentials --config "$cfg" --server http://localhost:8080/auth --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null 2>&1

rol_con_permiso() {
  local rol=$1 descripcion=$2 id
  if [ -z "$("$kc" get roles --config "$cfg" -r mcp-app -q "search=$rol" --fields name --format csv --noquotes | grep -x "$rol" || true)" ]; then
    "$kc" create roles --config "$cfg" -r mcp-app -s "name=$rol" -s "description=$descripcion" >/dev/null
    echo "rol $rol: creado." >&2
  fi
  id=$("$kc" get "roles/$rol" --config "$cfg" -r mcp-app --fields id --format csv --noquotes)
  # Permite que el rol llegue al token del cliente (equivale a scopeMappings del realm versionado). Es idempotente.
  "$kc" create "clients/$cliente/scope-mappings/realm" --config "$cfg" -r mcp-app -b "[{\"id\":\"$id\",\"name\":\"$rol\"}]" >/dev/null
}

cliente=$("$kc" get clients --config "$cfg" -r mcp-app -q clientId=mcp-app-cliente --fields id --format csv --noquotes)
[ -n "$cliente" ] || { echo "ERROR: no existe el cliente mcp-app-cliente." >&2; exit 1; }
basic=$("$kc" get client-scopes --config "$cfg" -r mcp-app --fields id,name --format csv --noquotes | grep ',basic$' | cut -d, -f1)
[ -n "$basic" ] || { echo "ERROR: no existe el scope basic." >&2; exit 1; }
if ! "$kc" get "client-scopes/$basic/protocol-mappers/models" --config "$cfg" -r mcp-app --fields name --format csv --noquotes | grep -qx roles-de-realm; then
  # Igual que el mapper del realm versionado (deploy/keycloak/realm-mcp-app.json).
  "$kc" create "client-scopes/$basic/protocol-mappers/models" --config "$cfg" -r mcp-app -b '{
    "name": "roles-de-realm",
    "protocol": "openid-connect",
    "protocolMapper": "oidc-usermodel-realm-role-mapper",
    "config": {
      "claim.name": "realm_access.roles",
      "jsonType.label": "String",
      "multivalued": "true",
      "access.token.claim": "true",
      "id.token.claim": "false",
      "introspection.token.claim": "true",
      "userinfo.token.claim": "false"
    }
  }' >/dev/null
  echo "scope basic: mapper roles-de-realm creado." >&2
fi
# Cliente de la descarga de informes (cierre de la Parte 13): sirve SOLO para comprobar en el navegador quién abre un
# enlace de descarga. Público, con PKCE, una única dirección de retorno exacta, sin roles ni scopes de tareas. Igual que
# en deploy/keycloak/realm-mcp-app.json (el realm se importa solo la primera vez: sin esto, los entornos ya creados no lo
# tendrían). Idempotente.
descargas=$("$kc" get clients --config "$cfg" -r mcp-app -q clientId=mcp-app-descargas --fields id --format csv --noquotes)
if [ -z "$descargas" ]; then
  "$kc" create clients --config "$cfg" -r mcp-app -b '{
    "clientId": "mcp-app-descargas",
    "name": "Descarga de informes (navegador)",
    "description": "Cliente público con PKCE: solo sirve para comprobar en el navegador QUIÉN abre un enlace de descarga de un informe. No lleva roles ni scopes de tareas.",
    "enabled": true,
    "protocol": "openid-connect",
    "publicClient": true,
    "standardFlowEnabled": true,
    "implicitFlowEnabled": false,
    "directAccessGrantsEnabled": false,
    "serviceAccountsEnabled": false,
    "consentRequired": false,
    "fullScopeAllowed": false,
    "redirectUris": ["https://localhost/descargas/retorno"],
    "webOrigins": [],
    "attributes": { "pkce.code.challenge.method": "S256", "post.logout.redirect.uris": "-" },
    "defaultClientScopes": ["basic"],
    "optionalClientScopes": []
  }' >/dev/null
  echo "cliente mcp-app-descargas: creado." >&2
fi
rol_con_permiso tecnico "Ve y gestiona solo sus tareas y horas"
rol_con_permiso responsable "Solo lectura de lo suyo y de su equipo en las fechas a su cargo"
rol_con_permiso administracion "Solo lectura de todo; presupuestos, usuarios, roles y cierre de mes"
rol_con_permiso direccion "Resúmenes; detalle por técnico con motivo auditado"
for usuario in pepe luis; do
  "$kc" add-roles --config "$cfg" -r mcp-app --uusername "$usuario" --rolename tecnico
  echo "$usuario: rol tecnico asegurado." >&2
done

crear() {
  local usuario=$1 nombre=$2 rol=$3 existente clave
  existente=$("$kc" get users --config "$cfg" -r mcp-app -q "username=$usuario" -q exact=true --fields id --format csv --noquotes)
  if [ -n "$existente" ]; then
    echo "$usuario: ya existe, no se toca." >&2
    return
  fi
  clave=$(set +o pipefail; head -c 64 /dev/urandom | od -An -tx1 | tr -d ' \n' | head -c 32)
  "$kc" create users --config "$cfg" -r mcp-app \
    -s "username=$usuario" -s enabled=true -s "firstName=$nombre" -s lastName=Local \
    -s "email=$usuario@example.invalid" -s emailVerified=true >/dev/null
  "$kc" set-password --config "$cfg" -r mcp-app --username "$usuario" --new-password "$clave"
  "$kc" add-roles --config "$cfg" -r mcp-app --uusername "$usuario" --rolename "$rol"
  echo "$usuario: creado con el rol $rol." >&2
  echo "$usuario $clave"
}

crear marivi Marivi administracion
crear elias Elias direccion
crear montse Montse responsable
KC
echo "Hecho. Contraseñas en: $salida (ábrelo en tu editor; no lo pegues en el chat)."
