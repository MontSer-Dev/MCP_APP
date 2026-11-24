#!/usr/bin/env bash
# Genera el fichero de secretos de la producción local (Parte 8, C1; decisión L17): contraseñas aleatorias
# para los cuatro roles de PostgreSQL, el administrador de Keycloak y los usuarios sintéticos pepe y luis.
# - El fichero va FUERA del repositorio: la carpeta del repositorio se comparte con el contenedor de
#   desarrollo, y así el agente nunca lo ve. Se niega a escribir dentro del repositorio.
# - Nunca muestra los valores y se niega a sobrescribir un fichero existente.
# - Permisos 600 donde el sistema de ficheros los admite (Linux). En Windows (NTFS), chmod no tiene efecto:
#   el fichero queda con los permisos heredados de su carpeta (ver docs/configuracion.md).
# Uso (Git Bash en Windows, desde la raíz del repositorio):
#   bash scripts/deploy/generar-env-produccion.sh /c/mcp-app-produccion/.env.produccion
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Uso: $0 <ruta fuera del repositorio>/.env.produccion" >&2
  exit 1
fi
target="$1"
repo_root=$(cd "$(dirname "$0")/../.." && pwd -P)
# Todas las comprobaciones van ANTES de crear nada. realpath -m resuelve la carpeta aunque todavía no exista.
target_dir=$(realpath -m -- "$(dirname "$target")")

# En minúsculas: Windows (NTFS) no distingue C:\DEV_SPEC de C:\dev_spec.
case "${target_dir,,}/" in
  "${repo_root,,}"/*)
    echo "Me niego a escribir secretos dentro del repositorio: elige una carpeta fuera." >&2
    exit 1
    ;;
esac
# -L también detecta un enlace simbólico que apunta a un fichero que no existe.
if [ -e "$target" ] || [ -L "$target" ]; then
  echo "Me niego a sobrescribir $target. Bórralo a mano si de verdad quieres regenerarlo." >&2
  exit 1
fi
mkdir -p -- "$target_dir"

random_secret() {
  openssl rand -hex 24
}

umask 077
{
  echo "# Secretos de la producción local, generados por scripts/deploy/generar-env-produccion.sh."
  echo "# Nunca dentro del repositorio ni en un commit."
  echo "POSTGRES_PASSWORD=$(random_secret)"
  echo "APP_DB_USER=app_user"
  echo "APP_DB_PASSWORD=$(random_secret)"
  echo "IDENTITY_DB_USER=identity_user"
  echo "IDENTITY_DB_PASSWORD=$(random_secret)"
  echo "MIGRATOR_DB_USER=migrator_user"
  echo "MIGRATOR_DB_PASSWORD=$(random_secret)"
  echo "KEYCLOAK_DB_USER=keycloak_user"
  echo "KEYCLOAK_DB_PASSWORD=$(random_secret)"
  echo "KC_BOOTSTRAP_ADMIN_USERNAME=admin"
  echo "KC_BOOTSTRAP_ADMIN_PASSWORD=$(random_secret)"
  echo "PEPE_PASSWORD=$(random_secret)"
  echo "LUIS_PASSWORD=$(random_secret)"
} > "$target"
chmod 600 "$target"

echo "Creado $target con valores aleatorios (no se muestran)."
