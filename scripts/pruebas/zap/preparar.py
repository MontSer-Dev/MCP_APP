"""Prepara el análisis de API de ZAP en el entorno de pruebas (Parte 9, A1).

Se ejecuta dentro del contenedor de ZAP, en la red del Caddy de pruebas:
- luis (usuario ficticio) crea una tarea y su id se escribe en el OpenAPI, para que ZAP ataque con el token
  de pepe una tarea que no es suya;
- escribe el token de pepe en la salida estándar, que zap-api.sh captura en una variable sin mostrarla.
Las contraseñas llegan por variables de entorno (PEPE_PASSWORD, LUIS_PASSWORD). Los errores no muestran
ni contraseñas ni tokens.
"""

import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://localhost"
TOKEN_URL = BASE + "/auth/realms/mcp-app/protocol/openid-connect/token"
PLANTILLA = "/zap/plan/mcp-openapi.plantilla.yaml"
SALIDA = "/zap/wrk/mcp-openapi.yaml"

# Se verifica TLS contra la raíz pública de la autoridad local del Caddy de pruebas, que zap-api.sh copia
# del contenedor: no está en el almacén del sistema.
CONTEXTO_TLS = ssl.create_default_context(cafile="/zap/wrk/caddy-raiz.crt")


def fallar(mensaje):
    print(mensaje, file=sys.stderr)
    sys.exit(1)


def post(url, datos, cabeceras):
    peticion = urllib.request.Request(url, data=datos, headers=cabeceras, method="POST")
    try:
        with urllib.request.urlopen(peticion, context=CONTEXTO_TLS, timeout=30) as respuesta:
            return respuesta.read().decode()
    except urllib.error.HTTPError as error:
        fallar(f"Petición rechazada ({error.code}) en {urllib.parse.urlsplit(url).path}.")


def token(usuario, variable):
    contrasena = os.environ.get(variable)
    if not contrasena:
        fallar(f"Falta la variable {variable}.")
    formulario = urllib.parse.urlencode(
        {"grant_type": "password", "client_id": "zap-pruebas", "username": usuario, "password": contrasena}
    ).encode()
    respuesta = post(TOKEN_URL, formulario, {"Content-Type": "application/x-www-form-urlencoded"})
    return json.loads(respuesta)["access_token"]


def crear_tarea_de(token_usuario):
    llamada = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": "crear_tarea", "arguments": {"titulo": "Tarea de luis (objetivo de ZAP)"}},
    }
    cabeceras = {
        "Authorization": "Bearer " + token_usuario,
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    respuesta = post(BASE + "/mcp", json.dumps(llamada).encode(), cabeceras)
    # Respuesta en formato SSE: «event: message» y «data: {...}».
    datos = next((linea[6:] for linea in respuesta.splitlines() if linea.startswith("data: ")), None)
    if datos is None:
        fallar("Respuesta inesperada al crear la tarea de luis.")
    try:
        return json.loads(datos)["result"]["structuredContent"]["tarea"]["id"]
    except (KeyError, TypeError, ValueError):
        fallar("Respuesta inesperada al crear la tarea de luis.")


def main():
    id_ajena = crear_tarea_de(token("luis", "LUIS_PASSWORD"))
    with open(PLANTILLA, encoding="utf-8") as plantilla:
        contenido = plantilla.read().replace("__ID_TAREA_AJENA__", id_ajena)
    with open(SALIDA, "w", encoding="utf-8") as salida:
        salida.write(contenido)
    print(f"OpenAPI preparado; tarea ajena: {id_ajena}", file=sys.stderr)
    print(token("pepe", "PEPE_PASSWORD"))


if __name__ == "__main__":
    main()
