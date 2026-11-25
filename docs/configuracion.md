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
- `ALLOWED_ORIGINS` se fija a mano, y todos sus orígenes son `https` (los de por defecto, `http://localhost`, son de desarrollo);
- `MCP_USE_LOG_LEVEL` solo se admite ausente, vacía o con el valor `info` (Parte 9, B1). El registro de peticiones de mcp-use queda fijado en `info` (`index.ts`), y esta variable lo sustituiría: en `debug` o `trace` añade entradas, salidas y cuerpos de las peticiones, con contenido de tareas (`docs/monitorizacion.md`). Con cualquier otro valor el servidor no arranca.

Si una regla no se cumple, el servidor no arranca y el error es genérico: nombra la variable («El servidor no está configurado: MCP_USE_LOG_LEVEL.») y nunca repite el valor recibido (`src/config/production-config.ts`; `test/config/production-config.test.ts`). Fuera de producción no se exige nada: en desarrollo `MCP_USE_LOG_LEVEL=debug` sigue permitido.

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

## Endurecimiento del borde (Parte 9, A4)

Cambios en `deploy/Caddyfile`, `deploy/docker-compose.yml` y el realm, con sus pruebas en `test/deploy/borde.test.ts`. Cierran los avisos de ZAP asignados a A4 (`docs/seguridad/zap-parte-09.md`, sección 4).

### Cabeceras que pone Caddy

Caddy las pone al enviar cada respuesta (`defer`). Así cubren también lo que la aplicación no controla: los 401 y los metadatos OAuth que mcp-use responde antes de los middlewares, y las páginas de Keycloak.

| Cabecera | Dónde | Por qué |
|---|---|---|
| `Strict-Transport-Security: max-age=31536000` | Todo `https://localhost` | ASVS 14.4.5. Ver «HSTS en localhost», abajo. |
| `X-Content-Type-Options: nosniff` | Todo | ASVS 14.4.4. Es el mismo valor que pone la aplicación y Keycloak; Caddy lo sustituye, no lo duplica. |
| `Referrer-Policy: no-referrer` | Todo | ASVS 14.4.6. Mismo valor que la aplicación y Keycloak. |
| `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` | Todo | Ni la aplicación ni el inicio de sesión de Keycloak usan esas funciones. |
| `Cross-Origin-Resource-Policy: same-origin` | Todo | Ninguna otra web puede incrustar las respuestas con `<script>` o `<img>`. No afecta a `fetch` con CORS (el Inspector) ni a los clientes MCP, que no son navegadores. Tampoco al widget: va en línea dentro del recurso MCP (`mcp-use build --inline`) y no pide ficheros al servidor. Si algún día el widget cargara ficheros del servidor desde el dominio del host (`*.claudemcpcontent.com`), habría que revisar esta cabecera para esas rutas. |
| `Cross-Origin-Opener-Policy: same-origin` | Solo fuera de `/auth` | La aplicación no sirve páginas, así que no cambia nada visible. En `/auth` no se pone: un COOP en la página de inicio de sesión corta la relación con la ventana que la abrió, y un cliente web que inicie sesión en una ventana emergente (Claude web, pendiente en Z1) dejaría de recibir el resultado. |
| `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` | Solo fuera de `/auth`, y solo si la respuesta no la trae | ASVS 14.4.3. Es la misma CSP de la aplicación (`src/http/cache-headers.ts`); Caddy la añade a las respuestas previas de mcp-use. Keycloak mantiene la suya (justificada en zap-parte-09, sección 4). |
| `Cross-Origin-Embedder-Policy` | No se pone | Solo sirve para activar el aislamiento entre orígenes de una página, que nada de este proyecto necesita. En las páginas de Keycloak obligaría a marcar cada recurso de sus temas y podría romper el inicio de sesión. |
| `Content-Disposition: attachment` | No se pone en el borde | ASVS 14.4.2 sigue parcial: la aplicación la pone en sus JSON, pero no en los 401 ni en los metadatos de mcp-use. Los consumen clientes OAuth, no navegadores, y con `nosniff` y la CSP anterior el navegador no puede ejecutarlos como página. |

### HSTS en localhost

- **Qué hace un navegador:** HSTS se aplica al nombre, no al puerto. Si un navegador lo guardara para `localhost`, convertiría también `http://localhost:3000` (el servidor de desarrollo) y cualquier otro puerto local en `https`, y dejarían de funcionar. Por eso Chrome (desde la versión 132) y Firefox **ignoran** la cabecera cuando viene de `localhost`, y el estándar Fetch lo exige desde noviembre de 2024. Safari todavía no lo hace (WebKit, bug 282054). Fuentes: [intención de Chromium](https://groups.google.com/a/chromium.org/g/blink-dev/c/WJnjKYY2iSs), [WebKit 282054](https://bugs.webkit.org/show_bug.cgi?id=282054).
- **Además,** el RFC 6797 (sección 8.1) obliga a ignorar el HSTS recibido por una conexión con errores de certificado. Mientras no instales la raíz de Caddy, ningún navegador lo guarda.
- **Política elegida:** un año, sin `includeSubDomains` (los `*.localhost` son otras aplicaciones locales) y sin `preload` (no existe para `localhost`). Keycloak ya mandaba su propio HSTS con `includeSubDomains`; Caddy lo sustituye por este.
- **Impacto en el desarrollo:** ninguno con Chrome o Firefox actuales. Lo que protege de verdad es el día en que el servidor tenga un nombre público (PR D / Parte 10); entonces se revisan `includeSubDomains` y `preload`.
- **Si un navegador lo hubiera guardado** y `http://localhost:3000` saltara a `https`: en Chrome o Edge, `chrome://net-internals/#hsts` (o `edge://net-internals/#hsts`), «Delete domain security policies» con `localhost`. En Firefox, en el historial, clic derecho sobre el sitio, «Olvidar este sitio». En Safari, borrar el historial.

### Host desconocido

Cualquier petición por HTTPS con un `Host` distinto de `localhost` (por ejemplo `127.0.0.1`) recibe **421 Misdirected Request** y no llega a Keycloak ni a la aplicación. Antes recibía un 200 vacío. Una conexión que pide por SNI otro nombre ni siquiera completa el TLS: Caddy no tiene certificado para él. Por HTTP (puerto 80), Caddy sigue redirigiendo con 308 a `https://` y el mismo `Host`, y allí recibe el 421. Nunca redirige a otro nombre.

### Límites de cliente en el borde

Directivas propias de Caddy, sin módulos añadidos:

| Límite | Valor | Por qué |
|---|---|---|
| `request_body max_size` | 128 KiB (413 por encima) | La aplicación acepta 64 KiB (`MAX_BODY_BYTES`, Parte 6), y la mayor petición válida (título de 120 y descripción de 1000 caracteres) ocupa unos pocos KB. Entre 64 y 128 KiB sigue respondiendo la aplicación con su 413 en JSON-RPC. Por encima corta Caddy, y mcp-use ya no llega a leer en memoria cuerpos de hasta 4 MB (ASVS 12.1.1). Si se sube `MAX_BODY_BYTES` por encima de 128 KiB, hay que subir también este valor. |
| `timeouts read_header` | 10 s (Caddy: 1 min) | Una petición legítima manda sus cabeceras al momento; corta a los clientes lentos a propósito (Slowloris). |
| `timeouts read_body` | 30 s (Caddy: sin límite) | 128 KiB se envían en milisegundos. |
| `timeouts write` | 2 min (Caddy: sin límite) | El transporte es sin estado: cada respuesta, aunque vaya como `text/event-stream`, termina al responder, y el GET de `/mcp` da 204. Un flujo SSE largo se cortaría a los 2 minutos. |
| `timeouts idle` | 5 min | Valor por defecto de Caddy, escrito. |
| `max_header_size` | 16 KiB | Valor por defecto de Caddy, escrito. Cabe un token de acceso (unos 1–2 KB) y las cookies de Keycloak. 431 por encima. |

La limitación por número de peticiones sigue en la aplicación (Parte 6 y Parte 7). La prueba de carga (A3, docs/seguridad/carga-parte-09.md) confirmó los valores actuales y recomienda mantenerlos.

### Recursos por contenedor

`mem_limit` y `memswap_limit` con el mismo valor (sin swap extra) y `pids_limit`. Medido con `docker stats` en el entorno de pruebas, en reposo:

| Servicio | Uso medido | Memoria | Procesos | Por qué |
|---|---|---|---|---|
| `caddy` | 16 MB, 17 hilos | 256m | 128 | Margen amplio para conexiones simultáneas. |
| `app` | 62 MB, 11 hilos | 512m | 64 | Node ajusta su montón al límite del contenedor. |
| `migrate` | — (termina) | 256m | 64 | Solo aplica migraciones. |
| `db` | 65 MB, 11 procesos | 512m | 256 | `shared_buffers` por defecto es 128 MB. PostgreSQL abre un proceso por conexión (límite por defecto: 100). |
| `keycloak` | 1,5 GB sin límite, 71 hilos | 2g | 512 | Sin límite, la JVM reserva según la memoria del equipo. La guía de dimensionado de Keycloak da 1250 MB de uso base y un límite de 1360 MB, porque la JVM toma el 70 % del límite para el montón ([guía](https://www.keycloak.org/high-availability/multi-cluster/concepts-memory-and-cpu-sizing)). 2g deja margen para la importación del realm al arrancar. |

Si un servicio llega a su límite de memoria, Docker lo para y `restart: unless-stopped` lo vuelve a arrancar.

### TLS explícito

En `tls internal { ... }` del sitio, con los valores por defecto de Caddy escritos (ASVS 9.1.2 y 9.1.3):

- `protocols tls1.2 tls1.3`: nada por debajo de TLS 1.2.
- `ciphers`: en TLS 1.2, solo las seis suites ECDHE con cifrado autenticado (AES-GCM y ChaCha20-Poly1305). En TLS 1.3 las suites no se pueden configurar, y las de Go son todas seguras.
- Las curvas no se fijan: la documentación de Caddy recomienda no cambiarlas, y las de Go incluyen ya el intercambio poscuántico `x25519mlkem768`.

### Realm de producción

- **`post.logout.redirect.uris: "-"`: ninguna URL de vuelta tras cerrar la sesión.** Nadie la usa: las guías cierran la sesión con el endpoint `logout` sin URL de vuelta, y el runbook de token comprometido cierra las sesiones con la API de administración. El comodín anterior, `https://localhost/*`, permitía volver a cualquier ruta del servidor. Quitar el atributo no basta: según la ayuda de Keycloak, «A value of '+' or an empty field uses the list of valid redirect URIs. A value of '-' does not allow any post logout redirect URIs», y la importación pone `+` (comprobado en vivo: sin el atributo, la vuelta de `mcp-remote` era un destino válido).
- **`passwordPolicy`:** `length(12) and maxLength(128) and notUsername(undefined) and notEmail(undefined)` (ASVS 2.1.1 y 2.1.2; 2.1.7 sigue sin cumplirse, porque no se compara con contraseñas filtradas). Las contraseñas generadas tienen 48 caracteres hexadecimales y la cumplen. La lista de contraseñas prohibidas (`passwordBlacklist`) necesita añadir un fichero a la imagen de Keycloak; queda como riesgo residual.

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
