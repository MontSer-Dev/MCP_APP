# Configuración del servidor

Todas las variables de entorno que lee el servidor. Se validan con Zod al arrancar (salvo `LOCAL_DEMO_DATA`, que solo se activa con el valor exacto `true`): un valor no válido detiene el servidor, y el mensaje nombra la variable sin repetir su valor («El servidor no está configurado: NOMBRE.»).

Los secretos (contraseñas) llegan por variables de entorno, nunca en el código ni en la imagen. Valores de ejemplo, siempre sintéticos.

## Servidor HTTP (Parte 6)

| Variable | Qué es | Por defecto |
|---|---|---|
| `HOST` | Dirección en la que escucha | Ver `src/config/server-config.ts` |
| `PORT` | Puerto | Ver `src/config/server-config.ts` |
| `ALLOWED_ORIGINS` | Orígenes admitidos en la cabecera `Origin` | Ver `src/config/server-config.ts` |
| `ALLOWED_HOSTS` | Valores admitidos en la cabecera `Host` | Ver `src/config/server-config.ts` |
| `MAX_BODY_BYTES` | Tamaño máximo del cuerpo de una petición | Ver `src/config/server-config.ts` |
| `RATE_LIMIT_PER_MINUTE` | Peticiones por minuto en todo el servidor | 120 |
| `PERSON_RATE_LIMIT_PER_MINUTE` | Peticiones por minuto por persona (Parte 7) | 60 |
| `WRITE_LIMIT_PER_MINUTE` | Escrituras por minuto por persona | 20 |
| `WRITE_LIMIT_PER_DAY` | Escrituras al día por persona | 200 |

## Autenticación (Parte 7)

Obligatorias, sin valor por defecto.

| Variable | Qué es |
|---|---|
| `OAUTH_ISSUER` | Emisor de los tokens (el `iss`) |
| `OAUTH_JWKS_URL` | URL de las claves públicas del emisor |
| `MCP_RESOURCE_URL` | URL de este servidor como recurso protegido (el `aud`) |
| `MCP_USE_OAUTH_DEBUG` | Solo se admite ausente o vacía: esa depuración vuelca el contenido de los tokens |

## Persistencia (Parte 8, A1 y A3)

`PERSISTENCE` es obligatoria, sin valor por defecto (decisión L3 de la Parte 8):

- `postgres`: el servidor real.
- `memory`: solo pruebas y demostraciones. Los datos se pierden al parar.

Con `postgres` son obligatorias también estas, sin valor por defecto:

| Variable | Qué es |
|---|---|
| `DB_HOST` | Máquina de PostgreSQL |
| `DB_PORT` | Puerto de PostgreSQL |
| `DB_NAME` | Base de datos |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Rol de la aplicación: lee, inserta y actualiza tareas y auditoría; no borra ni vacía tablas, no purga la auditoría y no escribe en la tabla de control de migraciones (A4, migraciones 004 y 005) |
| `IDENTITY_DB_USER`, `IDENTITY_DB_PASSWORD` | Rol de identidad: la tabla de correspondencias, que el rol de la aplicación no puede leer (D6). Tiene que ser un usuario distinto |

`LOCAL_DEMO_DATA=true` (tareas de ejemplo para cada persona nueva) solo se admite con `memory`: con `postgres` el servidor no arranca, para no sembrar tareas ficticias en una base real.

## Reglas de producción (Parte 8, C2)

Con `NODE_ENV=production`, que la imagen fija siempre, el servidor no arranca con una configuración de desarrollo (decisión L17 de la Parte 8):

- `PERSISTENCE` tiene que ser `postgres`;
- `OAUTH_ISSUER` y `MCP_RESOURCE_URL` tienen que ser `https`;
- `MCP_URL`, la URL pública del servidor, se fija a mano y es `https`. mcp-use la usa para servir las vistas, y Claude calcula a partir de ella el dominio del widget;
- `ALLOWED_ORIGINS` se fija a mano, y todos sus orígenes son `https` (los de por defecto, `http://localhost`, son de desarrollo).

`OAUTH_JWKS_URL` puede ser `http` en una red interna (el servidor descarga las claves de Keycloak sin salir de ella).

## Migraciones (Parte 8, A2)

Las migraciones no las aplica el servidor. Se aplican antes, con un paso aparte:

```
npm run migrate
```

Usa `DB_HOST`, `DB_PORT` y `DB_NAME` y estos dos roles, que tienen que ser usuarios distintos:

| Variable | Qué es |
|---|---|
| `MIGRATOR_DB_USER`, `MIGRATOR_DB_PASSWORD` | Rol de migraciones: dueño del esquema `app` |
| `IDENTITY_DB_USER`, `IDENTITY_DB_PASSWORD` | Rol de identidad: dueño del esquema `identity` |

Nunca usa el rol de la aplicación. Muestra qué ficheros aplicó; si falla, da un mensaje genérico con, como mucho, el código de error de PostgreSQL.

## Imagen de producción (Parte 8, B1)

`Dockerfile` en la raíz, en tres etapas: compilación en `node:26.13.1-trixie-slim` y ejecución en `gcr.io/distroless/nodejs26-debian13:nonroot` (Node 26.13.1), las dos fijadas por digest (decisión L11 de la Parte 8). La imagen final no tiene shell ni gestor de paquetes. Corre con el usuario 65532, no puede modificar sus propios ficheros y arranca con `mcp-use start` sin el Inspector, en producción y sin telemetría.

```
docker build -t mcp-app .
```

Las variables de entorno de este documento llegan al arrancar, nunca dentro de la imagen. La imagen fija `NODE_ENV=production`, así que exige la configuración de producción (sección «Reglas de producción»): el compose de `deploy/` la proporciona (C1). Se ha comprobado que arranca sana con el sistema de ficheros de solo lectura:

```
docker run --read-only --cap-drop ALL --security-opt no-new-privileges -e HOST=0.0.0.0 -e PERSISTENCE=... mcp-app
```

Las migraciones se aplican con la misma imagen, como paso aparte y con las variables de la sección «Migraciones»:

```
docker run --rm -e DB_HOST=... mcp-app src/persistence/migrate-cli.ts
```

El widget se compila en línea (`mcp-use build --inline`, C2): su JS y su CSS van dentro del HTML del recurso MCP, así que el iframe del host no los pide a otro origen y no hace falta abrir CORS.

El healthcheck (`src/healthcheck.ts`) pide `GET /mcp`: el servidor está sano si contesta con un estado menor que 500.

## Producción local (Parte 8, C1)

`deploy/` levanta la producción en el propio equipo (decisión L17 de la Parte 8):

| Servicio | Qué es | Expuesto |
|---|---|---|
| `caddy` | Proxy con HTTPS en `https://localhost` (autoridad de certificación propia) y HTTP redirigido | Solo 80 y 443, solo en `127.0.0.1` |
| `app` | El servidor MCP (la imagen de este repositorio) | No: red interna |
| `migrate` | Aplica las migraciones y termina; la aplicación lo espera | No |
| `db` | PostgreSQL con cuatro roles (`deploy/postgres/init/01-roles.sh`, ADR-002) | No |
| `keycloak` | Keycloak en modo producción (imagen optimizada), en `https://localhost/auth`, realm `mcp-app` | No; su consola y el realm `master` están bloqueados en Caddy (403) |

Todos los servicios corren con el sistema de ficheros de solo lectura, sin ninguna capacidad del kernel y sin poder ganar privilegios. La aplicación, la base y Keycloak, además, con usuarios no root.

1. Generar los secretos **fuera del repositorio** (así el contenedor de desarrollo nunca los ve), desde Git Bash:
   ```
   bash scripts/deploy/generar-env-produccion.sh /c/mcp-app-produccion/.env.produccion
   ```
   Se niega a escribir dentro del repositorio, aunque la ruta lleve otras mayúsculas, y a sobrescribir. En Linux deja el fichero con permisos 600. En Windows (NTFS), `chmod` no tiene efecto: el fichero hereda los permisos de su carpeta, así que en un equipo con más cuentas conviene restringirla.
2. Arrancar, desde la raíz del repositorio:
   ```
   docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml up -d --build
   ```
3. El certificado raíz de Caddy, para que un cliente confíe en `https://localhost`:
   ```
   docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml cp caddy:/data/caddy/pki/authorities/local/root.crt C:\mcp-app-produccion\caddy-root.crt
   ```
   El curl de Windows necesita además `--ssl-no-revoke`: una autoridad local no publica lista de revocación.

Nunca uses `docker compose config` con el fichero de secretos: muestra los valores.

## Copias de seguridad (Parte 8, C3)

Servicios de operaciones de `deploy/docker-compose.yml`, con el perfil `operaciones`: `up` no los arranca, se lanzan a mano. Las tres carpetas de Windows quedan fuera del repositorio:

| Variable | Por defecto | Qué guarda |
|---|---|---|
| `COPIAS_DIR` | `C:/mcp-app-copias` | Las copias cifradas y sus resúmenes SHA-256 |
| `CLAVES_DIR` | `C:/mcp-app-produccion/claves` | La clave pública (`copias-publica.asc`), la única que usa el servidor |
| `CLAVE_PRIVADA_DIR` | `C:/mcp-app-clave-copias` | La clave privada (`copias-privada.asc`), protegida con frase de paso; solo se monta para restaurar. Guárdala fuera del equipo |

Con `E` como abreviatura de `docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml --profile operaciones`:

1. **Una sola vez, generar las claves** (sin red; gpg pide la frase de paso): `E run --rm claves`.
2. **Copia** (las bases `mcp_app` y `keycloak`, cifradas con la clave pública; se conservan las 7 últimas de cada una): `E run --rm copia`. Para la copia diaria, programar ese comando en el Programador de tareas de Windows (en un servidor, con `cron`).
3. **Prueba de restauración** (con la clave privada y su frase de paso): `E run --rm restaurar <fecha>`. Comprueba el resumen, descifra, restaura en una base aparte (`mcp_app_restaurada`) y compara con la base en uso las identidades, los alias y las tareas (ALIAS-007). La base restaurada se borra al terminar.

Las copias se cifran con `gpg` (OpenPGP, con protección de integridad: una copia manipulada no se descifra). `openssl enc` se descartó porque no detecta manipulaciones.

## Separación de entornos (Parte 8, C4)

Refuerzo V3: «Separar entornos, identidades, claves, backups y telemetría de producción y pruebas». Cada entorno tiene lo suyo y no comparte nada con los demás:

| Qué | Desarrollo (`.devcontainer/`) | CI (`.github/workflows/ci.yml`) | Producción local (`deploy/`) |
|---|---|---|---|
| Proyecto de Docker | `mcp-app-dev` | Servicio efímero del trabajo | `mcp-app-produccion` |
| Dirección | `http://localhost:3000` | Ninguna | `https://localhost` (solo 80 y 443 en `127.0.0.1`) |
| Identidades | Realm `mcp-app-dev` en `http://localhost:8180` | Tokens de prueba firmados en la propia prueba | Realm `mcp-app` en `https://localhost/auth`, sin datos de ejemplo |
| Secretos | `.env` y `.env.keycloak` del repositorio, ignorados por Git | Contraseña desechable por ejecución (`ci-ephemeral-<run_id>`) | `C:\mcp-app-produccion\.env.produccion`, fuera del repositorio; el contenedor de desarrollo no lo ve |
| Base de datos | Volumen de `mcp-app-dev` | Desaparece al acabar el trabajo | Volumen `mcp-app-produccion_pgdata`; `scram` también en el socket local, sin `trust` |
| Claves y copias | No hay | No hay | Clave pública en `C:\mcp-app-produccion\claves`; copias en `C:\mcp-app-copias`; clave privada fuera del equipo |
| Telemetría de mcp-use | Desactivada (`.devcontainer/docker-compose.yml`) | Desactivada (`ci.yml`) | Desactivada en la imagen (`Dockerfile`), y además la red interna no tiene salida a Internet |

Los usuarios `pepe` y `luis` existen en los dos realms, pero con contraseñas distintas: las de producción las genera el script del paso 1 de «Producción local».
