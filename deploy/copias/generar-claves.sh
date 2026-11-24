#!/usr/bin/env bash
# Genera el par de claves de las copias (Parte 8, C3; decisión L17). Se ejecuta UNA vez dentro del servicio
# `claves` (sin red), y la frase de paso la escribe el responsable cuando gpg la pide:
#   docker compose --env-file <secretos> -f deploy/docker-compose.yml --profile operaciones run --rm claves
# - /claves/copias-publica.asc: la clave pública, la única que usa el servidor para cifrar.
# - /clave-privada/copias-privada.asc: la clave privada, protegida con la frase de paso. Guárdala fuera del
#   equipo (por ejemplo, en una memoria USB) junto con la frase en un gestor de contraseñas: sin ellas, las
#   copias no se pueden restaurar.
# Se niega a sobrescribir claves existentes.
set -euo pipefail

publica=/claves/copias-publica.asc
privada=/clave-privada/copias-privada.asc
for fichero in "$publica" "$privada"; do
  if [ -e "$fichero" ]; then
    echo "Me niego a sobrescribir $fichero." >&2
    exit 1
  fi
done

GNUPGHOME=$(mktemp -d)
export GNUPGHOME
trap 'rm -rf "$GNUPGHOME"' EXIT

identidad="Copias MCP App (produccion local) <copias@mcp-app.invalid>"
echo "gpg va a pedir la frase de paso de la clave privada (dos veces)."
gpg --pinentry-mode loopback --quick-generate-key "$identidad" ed25519 sign never
huella=$(gpg --list-keys --with-colons "$identidad" | awk -F: '/^fpr:/ { print $10; exit }')
gpg --pinentry-mode loopback --quick-add-key "$huella" cv25519 encr never

umask 077
gpg --armor --export "$huella" > "$publica"
gpg --pinentry-mode loopback --armor --export-secret-keys "$huella" > "$privada"
echo "Clave pública: $publica"
echo "Clave privada (protegida con tu frase de paso): $privada"
echo "Huella: $huella"
