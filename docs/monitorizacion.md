# Monitorización y alertas mínimas

> **Implementada (opción A).** El responsable aprobó la opción A (L13). Los cambios 1 a 5 de la sección 4 están hechos; lo implementado, las desviaciones respecto a la propuesta y las instrucciones de uso están en las secciones 4.1 a 4.3. Quedan pendientes: el registro de la tarea programada y la prueba controlada (sección 5), que hace el responsable, y la rotación de registros (cambio 6), a la espera de que decida el plazo. El resto del documento conserva la propuesta tal como se aprobó.

Origen: Parte 9, tarea B1 (`odd/tasks/parte-09-verificacion.md`, S2.6, S3.5 y S4).

- S2.6: «Monitorización: comprobación de salud, alertas ante picos de errores 5xx, de respuestas 429 y de fallos de autenticación.»
- S3.5: «5. Propuesta de monitorización y alertas mínimas, sin registrar datos sensibles.»
- S4: «Las alertas se disparan en una prueba controlada.»
- S3: «Antes de añadir herramientas nuevas, pídeme permiso y justifícalas.»

Ámbito: la producción local (`deploy/docker-compose.yml`, proyecto `mcp-app-produccion`) y el entorno de pruebas (`-p mcp-app-pruebas`), ambos en el equipo Windows del responsable con Docker Desktop.

Convenciones de este documento:

- «Verificado» significa comprobado en esta sesión leyendo el código o la configuración citados, o contando líneas de los registros del entorno de pruebas sin copiar su contenido.
- «No verificado» marca lo que procede de la documentación o del conocimiento general y debe confirmarse en la prueba controlada.

## 1. Estado actual

### 1.1 Lo que existe hoy

| Señal                                      | Fuente                                                                                                                                                                                                                                                                                                                         | ¿Disponible hoy?                                                                                                                                                                                                                                                                                                                                                                                                                  | Riesgo de datos sensibles                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Salud de la aplicación                     | `HEALTHCHECK` de la imagen (`Dockerfile:46`, cada 30 s, 3 reintentos) que ejecuta `src/healthcheck.ts`: `GET /mcp` sin token, sano si el estado es menor que 500                                                                                                                                                              | Sí, como estado de Docker (`healthy`/`unhealthy`). Nadie lo vigila ni avisa                                                                                                                                                                                                                                                                                                                                                       | Ninguno: solo mira el código de estado (`src/healthcheck.ts:1-15`)                                                                                                                                                                                                                                                                                                                                                                                        |
| Salud de Keycloak                          | `healthcheck` de compose (`deploy/docker-compose.yml:173-183`): `GET /auth/health/ready` en el puerto de gestión 9000; `KC_HEALTH_ENABLED=true` (`deploy/keycloak/Dockerfile`)                                                                                                                                                | Sí, como estado de Docker. Sin aviso                                                                                                                                                                                                                                                                                                                                                                                              | Ninguno                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Salud de PostgreSQL                        | `healthcheck` de compose con `pg_isready` cada 5 s (`deploy/docker-compose.yml:131-135`)                                                                                                                                                                                                                                        | Sí, como estado de Docker. Sin aviso                                                                                                                                                                                                                                                                                                                                                                                              | Ninguno                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Salud de Caddy                             | —                                                                                                                                                                                                                                                                                                                              | **No**: el servicio `caddy` no tiene `healthcheck` (`deploy/docker-compose.yml:12-38`). Solo se sabe si el contenedor está en marcha                                                                                                                                                                                                                                                                                              | —                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Registro de peticiones de la aplicación    | Registrador de peticiones de mcp-use 2.12.3 (`requestLogger`), activo por defecto: `MCPServer` lo registra salvo `config.logging.enabled: false` (`node_modules/mcp-use/dist/logging.d.ts`). `index.ts:49-79` no fija la opción `logging`. Escribe en la salida estándar, una línea por petición                              | Sí. Verificado en los registros de `mcp-app-pruebas-app-1`: líneas como `GET /mcp 401 0ms` o `tools/call crear_tarea /mcp 200 client=unknown`. No llevan fecha: la añade `docker logs --timestamps`                                                                                                                                                                                                                              | Bajo en el nivel `info`: método HTTP o JSON-RPC, «sujeto» JSON-RPC (nombre de la herramienta, URI del recurso o `clientInfo`), ruta, estado, cliente y duración; sin identidad, sin argumentos y sin cabeceras. **Riesgo:** `MCP_USE_LOG_LEVEL=debug` o `trace` lo sustituye y añade entradas y salidas (contenido de tareas) y, en `trace`, cuerpos completos; `Authorization` se redacta. Hoy nada impide fijar esa variable en producción. El «sujeto» de un `tools/call` lo elige el cliente (se vio un nombre de herramienta inyectado por ZAP): es texto no fiable |
| Registro interno de la aplicación          | `writeInternalLog` (`src/observability/internal-log.ts:8-10`): JSON en la salida de errores con `fecha`                                                                                                                                                                                                                        | Sí, para cuatro eventos: `token_rechazado` (`src/auth/oauth-provider.ts:43-47`, con `codigo` y `motivo` saneado), `error_interno` (`src/mcp/tool-errors.ts:42-50`, con `correlacion`, `tipo` y `traza` sin mensaje), `error_pool_base_de_datos` (`src/persistence/create-persistence.ts:34-38`, con `rol` y `codigo`) y `auditoria_fallida` (`src/mcp/audited-tool.ts:47-52`)                                                     | Bajo en los tres primeros. **Hallazgo:** `auditoria_fallida` copia el evento de auditoría completo, incluido `subject`, que es el `tecnico_id` (`src/mcp/audited-tool.ts:50` y `67-76`; la columna `app.audit_events.subject` se cruza con `app.users.tecnico_id` en `docs/runbooks/abuso-de-capacidad.md:39-43`). CLAUDE.md lo prohíbe en registros. Solo se escribe si falla la escritura de la auditoría                                       |
| Respuestas 401 en `/mcp`                   | El proveedor OAuth de mcp-use responde 401; el registrador de peticiones lo anota porque va antes en la cadena (orden comprobado en `node_modules/mcp-use/dist/index-node.js`: validación de `Host`, registrador, cuerpo JSON, `Origin`, metadatos OAuth)                                                                     | Sí, como `POST /mcp 401`. Un token presente pero inválido además deja `token_rechazado`. Una petición **sin** token no pasa por el verificador y solo deja la línea del registrador. El `healthcheck` genera un `GET /mcp 401` cada 30 s (534 en los registros de pruebas, todos `GET`)                                                                                                                                         | Bajo                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Respuestas 403                             | Guardia de `Origin` (`index.ts:86`); validación de `Host` de mcp-use; bloqueo del borde (`deploy/Caddyfile:17-20`)                                                                                                                                                                                                             | En parte: el 403 por `Host` lo produce un middleware anterior al registrador, así que no se anota (por lectura del código, no observado). El 403 del borde no se registra (Caddy sin registro de accesos)                                                                                                                                                                                                                        | Bajo                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Respuestas 429                             | `src/http/rate-limit.ts:36-90`: límite general, por persona y de escrituras por minuto y por día, con `Retry-After`                                                                                                                                                                                                            | En parte: la aplicación no escribe ningún evento propio (no hay llamada al registro interno en `rate-limit.ts`), pero el registrador de mcp-use debería anotar `POST /mcp 429`, porque los `server.use` van detrás de él. **No verificado en registros:** en pruebas los límites están a 100000 (`deploy/pruebas/docker-compose.zap.yml`) y no hay ningún 429. La línea no dice qué límite saltó                                 | Bajo                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Errores 5xx                                | Excepciones no capturadas (el registrador anota 500); Caddy responde 502 si la aplicación no contesta                                                                                                                                                                                                                         | En parte. **Importante:** un fallo interno en una herramienta (por ejemplo, la base caída) **no** es un 5xx HTTP: la herramienta devuelve `error_interno` dentro de una respuesta 200 (`src/mcp/tool-errors.ts:42-51`). Se ve como evento `error_interno` en el registro interno, no como estado HTTP. El 502 del borde no queda en ningún registro de accesos. En los registros de pruebas, tras ZAP: 3051 respuestas 200, 641 400 y 534 401, y ningún 5xx | Bajo                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Registro de Caddy                          | Salida estándar de Caddy                                                                                                                                                                                                                                                                                                       | Solo registros de arranque y de TLS (`admin`, `http`, `tls`, `pki`). **Sin registro de accesos**: el `Caddyfile` no tiene directiva `log`. Que Caddy escriba `http.log.error` ante un 502 sin directiva `log` es **no verificado** (no hay ninguno en los registros de pruebas)                                                                                                                                                  | Si se activa el registro de accesos sin filtros, incluiría la IP de origen y las consultas de las URL de Keycloak (`session_code`, `tab_id`…). Caddy redacta por defecto `Authorization` y las cookies (opción global `log_credentials` desactivada; no verificado en esta versión)                                                                                                                                                                      |
| Fallos de inicio de sesión en Keycloak     | Escuchador de eventos `jboss-logging` por defecto de Keycloak 26.8.2, en la salida del contenedor                                                                                                                                                                                                                              | Sí, aunque el realm no guarda eventos (`deploy/keycloak/realm-mcp-app.json` no tiene `eventsEnabled`, que por defecto es falso; solo `bruteForceProtected: true` en la línea 11). Verificado: 6 líneas `LOGIN_ERROR` en `mcp-app-pruebas-keycloak-1`                                                                                                                                                                              | **Alto**: cada línea lleva `userId` (el `subject`), `username`, `ipAddress`, `clientId`, `redirect_uri` y `error` (solo se comprobaron los nombres de los campos). Nunca se copian; solo se cuentan                                                                                                                                                                                                                                                     |
| Registro de PostgreSQL                     | Salida estándar del contenedor `db`, con la configuración por defecto (el compose no pasa opciones de registro)                                                                                                                                                                                                                | Sí: líneas `LOG:` de puntos de control y arranque                                                                                                                                                                                                                                                                                                                                                                                 | Bajo: los fallos de conexión nombran el rol de base de datos, no a personas                                                                                                                                                                                                                                                                                                                                                                              |
| Auditoría de escrituras                    | Tabla `app.audit_events` (`migrations/app/003-create-audit-events.sql`): fecha, `subject`, acción, herramienta, recurso, resultado, código y correlación                                                                                                                                                                       | Sí, pero solo para las seis herramientas de escritura (las cuatro de tareas y, desde la Parte 11, `gestionar_catalogo` y `gestionar_presupuestos`) que llegan a ejecutarse. Las peticiones cortadas con 401 o 429 no llegan a la herramienta y no aparecen (`docs/runbooks/abuso-de-capacidad.md:37`)                                                                                                                                                                                                                       | Contiene `subject` (`tecnico_id`): la monitorización no la usa                                                                                                                                                                                                                                                                                                                                                                                           |

### 1.2 Otros hechos que condicionan el diseño

- **Rotación de registros.** Ningún servicio de `deploy/docker-compose.yml` tiene `logging:`. Con el controlador por defecto de Docker (`json-file`), los registros no se rotan y se conservan mientras exista el contenedor (comportamiento documentado por Docker; la configuración del motor de Docker Desktop del equipo no se ha comprobado). Las líneas `LOGIN_ERROR` de Keycloak, con nombre de usuario e IP, se acumulan así sin plazo. `docs/privacidad/politica-retencion.md` no tiene fila para los registros de los contenedores.
- **Contadores en memoria.** Los límites de peticiones se pierden al reiniciar la aplicación (`docs/runbooks/abuso-de-capacidad.md:25`).
- **Red sin salida.** La aplicación, Keycloak y PostgreSQL viven en la red `interna`, sin salida a Internet (`docs/privacidad/telemetria.md`). Cualquier herramienta de alertas que necesite enviar avisos fuera rompe ese aislamiento o necesita otra red.
- **Entorno de pruebas.** Usa los mismos puertos del borde (`127.0.0.1:80` y `443`) que la producción local, así que solo puede estar en marcha uno de los dos a la vez (L3). Sus límites están subidos a 100000 por la superposición de ZAP (L5 y L6).

## 2. Diseño mínimo

### 2.1 Señales

| Señal                      | Qué se cuenta                                                                                                                                                         | De dónde se lee                                                       |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Salud de cada servicio     | Estado de Docker de `app`, `keycloak` y `db` (`running` y `healthy`) y estado de `caddy` (`running`), más una sonda HTTPS desde Windows a `https://localhost/mcp` que debe responder 401 | `docker inspect` y `curl` desde Windows                               |
| Errores 5xx                | Líneas del registrador con estado `5xx`, eventos `error_interno`, `error_pool_base_de_datos` y `auditoria_fallida`, y respuestas 5xx de la sonda HTTPS                 | `docker logs` de `app`; sonda                                         |
| Respuestas 429             | Líneas del registrador con estado `429`; con el cambio propuesto en la sección 4, también el evento `limite_superado` con el límite concreto                            | `docker logs` de `app`                                                |
| Fallos de autenticación    | Líneas `POST /mcp 401` (se excluye `GET /mcp 401`, que es el `healthcheck`), eventos `token_rechazado` y líneas `LOGIN_ERROR` de Keycloak (solo el número). Implementado: toda línea con 401 en `/mcp` salvo el `healthcheck` (sección 4.1) | `docker logs` de `app` y de `keycloak`                                |

### 2.2 Umbrales y ventanas

Ventana común de **5 minutos**, evaluada cada 5 minutos. Es la frecuencia que permite una tarea programada de Windows sin carga apreciable y está muy por debajo de los tiempos de respuesta de los runbooks (G1: «Contener de inmediato»; G2: «Contener en el día»).

| Alerta                    | Umbral (ventana de 5 min)                                                                                                    | Justificación                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Servicio caído            | Un servicio no `running`, o `unhealthy`, o la sonda HTTPS sin respuesta o con estado distinto de 401, en **dos evaluaciones seguidas** | Docker ya tarda unos 90 s en marcar la aplicación como `unhealthy` (30 s × 3). Pedir dos evaluaciones evita avisos por un reinicio normal (`restart: unless-stopped`)                                                                                                                                                                                                                                 |
| Pico de 5xx               | **1 o más**                                                                                                                  | La línea base es cero: ni el uso normal ni el ataque de ZAP produjeron un solo 5xx ni un `error_interno` en pruebas. En un servidor de un solo equipo, cualquier error interno merece mirarse (`docs/runbooks/perdida-de-datos.md`: base caída)                                                                                                                                                       |
| Pico de 429               | **5 o más**, o **1 o más** del límite diario de escrituras                                                                    | Con los límites vigentes (`docs/configuracion.md:16-19`: general 120/min, por persona 60/min, escrituras 20/min y 200/día), una persona solo ve un 429 aislado si el widget hace una ráfaga. Cinco en 5 minutos indican abuso sostenido o un límite mal ajustado. El límite diario bloquea a la persona hasta 24 horas (incidente de L6), así que avisa a la primera. A3 puede ajustar estas cifras |
| Fallos de autenticación   | **10 o más** `POST /mcp 401` más `token_rechazado`, o **5 o más** `LOGIN_ERROR`                                              | Un cliente legítimo recibe algún 401 al caducar su token y lo renueva: unos pocos por ventana son normales. Diez en 5 minutos superan con holgura una renovación. En Keycloak, cinco contraseñas erróneas en 5 minutos son más de lo que justifica un despiste. El realm solo activa `bruteForceProtected`, sin fijar `failureFactor`, así que rige el valor por defecto de Keycloak (no verificado) |

Las cifras son una propuesta inicial; tras la prueba controlada y A3 se fijan en la configuración del script, no en el código.

### 2.3 Campos permitidos y prohibidos

Lista de campos permitidos en cualquier evento nuevo que escriba la aplicación y en lo que guarde o muestre el vigilante:

| Campo                      | Valores                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `fecha`                    | ISO 8601 en UTC                                                                                                                 |
| `evento`                   | Conjunto cerrado: `token_rechazado`, `error_interno`, `error_pool_base_de_datos`, `auditoria_fallida`, `limite_superado`         |
| `nivel`                    | `aviso` o `error`                                                                                                               |
| `codigo`                   | Código interno o de OAuth, `^[a-z_]{1,64}$`                                                                                      |
| `limite`                   | Conjunto cerrado: `servidor`, `persona`, `escrituras_minuto`, `escrituras_dia`                                                  |
| `estado`                   | Código HTTP                                                                                                                     |
| `herramienta`              | Solo si es una de las cinco del catálogo (`src/security/tool-catalog.json`); cualquier otro valor se cuenta como `otra`          |
| `correlacion`              | UUID del error interno                                                                                                          |
| Recuentos por señal        | Números enteros                                                                                                                 |

Prohibido en eventos, alertas, ficheros de recuentos y evidencias de la prueba:

- tokens, cabeceras `Authorization`, cookies, `session_code`, `code` y `state` de OAuth;
- `subject`, `tecnico_id`, `userId` de Keycloak, nombres, nombres de usuario, correos e IP;
- alias (`TEC-0001`): la monitorización no necesita saber quién; el alias se busca después, en el runbook, si hace falta;
- argumentos de herramientas, contenido de tareas y mensajes de error de PostgreSQL o de Keycloak;
- líneas de registro copiadas: el vigilante solo cuenta coincidencias y nunca guarda ni muestra la línea.

## 3. Opciones

Ordenadas de más simple a más compleja.

### Opción A: sin herramientas nuevas (recomendada)

**Qué es.**

- La aplicación fija su registro en `info` y añade un evento `limite_superado` sin identidad (sección 4).
- Un vigilante pequeño en TypeScript, sin dependencias, se ejecuta en Windows con el Node ya instalado (22.20.0 según L10; ejecuta TypeScript directamente desde Node 22.18, igual que `src/healthcheck.ts` en la imagen). Por cada ventana:
  - lee `docker logs --since 5m --timestamps` de cada contenedor y `docker inspect` de su estado, por nombre de contenedor (sin el fichero de secretos);
  - hace la sonda HTTPS;
  - cuenta las señales con la lista de patrones de la sección 2.1;
  - compara con los umbrales;
  - añade una fila de recuentos a un CSV fuera del repositorio;
  - si algo supera su umbral, avisa.
- El aviso es una notificación de Windows lanzada por un script de PowerShell con las API que ya trae Windows (WinRT `ToastNotificationManager`; no verificado en este equipo; alternativa: `msg.exe`). Sin módulos de terceros como BurntToast.
- Una tarea del Programador de tareas de Windows ejecuta el vigilante cada 5 minutos.
- Sin registro de accesos en Caddy: lo que necesitan las alertas ya está en el registro de la aplicación, y el 502 del borde lo detecta la sonda.

**Ventajas.** Ninguna imagen ni dependencia nueva; ningún puerto nuevo; ninguna salida a Internet; la lógica de recuento se prueba con Vitest como el resto del proyecto; las alertas no salen del equipo.

**Inconvenientes.** No hay historial gráfico (solo el CSV); si el equipo está apagado no hay alertas, aunque tampoco servicio; `docker logs --since` relee la ventana en cada pasada (barato con este volumen); la tarea programada es un cambio en el equipo del responsable.

### Opción B: Uptime Kuma, solo para la salud

**Imagen verificada.** `louislam/uptime-kuma:2.5.12-slim`, índice `sha256:f2a9bc853deb2a6f37df229649f96d62efc3cb24e38b08eee79234f76613d063`, publicada el 2026-11-17 (Docker Hub y `docker buildx imagetools inspect`, 2026-11-25). Variante completa `2.5.12`: `sha256:8e4b6bef96417ec98a35dc103c99cc64fc229a01e584e56d95d9004d2003c02a`. Es la imagen que enlaza el proyecto, aunque no es una imagen «oficial» de Docker Hub. Tiene solo 8 días: conviene esperar a que madure antes de fijarla. Existe una 3.0.0 en beta, que se descarta.

**Salida y telemetría (no verificado).** Comprueba si hay versiones nuevas (se puede desactivar). Sus notificaciones se envían sobre todo a servicios externos (correo, Telegram, ntfy…), lo que exige salida a Internet o un receptor local de webhooks.

**Privacidad.** Bajo riesgo si solo mira estados HTTP. Añade una interfaz web con usuario y contraseña propios: un secreto más y una superficie de ataque más.

**Por qué no compensa.** Solo cubre la salud. Para 5xx, 429 y fallos de autenticación seguiría haciendo falta la opción A, así que suma una imagen, un volumen, un puerto y un secreto sin quitar trabajo.

### Opción C: Prometheus, Alertmanager y Grafana

**Imágenes verificadas** (2026-11-25):

- `prom/prometheus:v3.16.0`, `sha256:e04987641b57704f408e31f6373ba4138ecf27cb4a165d24aabb6c38fddd0f06`, publicada el 2026-11-05;
- `grafana/grafana:13.2.7`, `sha256:9fd7619deb8923fc422f2183c3f82fc8dc2f668fd2b54b087336f597cfd92b0d`, publicada el 2026-11-24 (demasiado reciente);
- `prom/alertmanager:v0.35.1`, publicada el 2026-11-24 (digest no comprobado).

**Qué exige.**

- Un extremo `/metrics` en la aplicación (dependencia nueva como `prom-client`, o exposición escrita a mano), métricas de Keycloak (`KC_METRICS_ENABLED`) y de Caddy, que con `admin off` necesitaría una ruta propia (no verificado).
- Un receptor para Alertmanager.

**Salida y telemetría (no verificado).** Grafana envía estadísticas de uso y comprueba versiones por defecto (`reporting_enabled`, `check_for_updates`); hay que desactivarlo. Prometheus y Alertmanager no envían telemetría.

**Privacidad.** Las etiquetas de las métricas son un canal nuevo por el que podría colarse una identidad. Exigiría la misma lista de campos permitidos y pruebas propias.

**Por qué no compensa ahora.** Tres o cuatro imágenes, extremos de métricas nuevos y más secretos para una aplicación local de un solo equipo y dos usuarios ficticios. Tiene sentido si el servidor sale a un alojamiento real (Z1) o en la Etapa 4, con más usuarios.

### Recomendación

**Opción A.** Cumple S2.6 y S3.5 sin herramientas nuevas, mantiene la red interna sin salida y deja la lógica de recuento bajo pruebas automáticas. Las opciones B y C quedan anotadas para cuando el servidor tenga una URL pública.

## 4. Cambios que implica la opción A

Cada cambio sigue TDD: primero la prueba en rojo, después el código mínimo.

| #   | Cambio                                                                                                                                                                                                                                                   | Ficheros                                                                                          | Prueba que se escribe primero                                                                                                                                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quitar `subject` (`tecnico_id`) de `auditoria_fallida`. Se conservan acción, herramienta, recurso, resultado, código, correlación y fecha                                                                                                                  | `src/mcp/audited-tool.ts`                                                                         | `test/mcp/write-audit.test.ts`: con la auditoría caída, la entrada del registro no tiene la clave `subject` ni contiene el identificador interno de la persona                                                                                                                                                                                       |
| 2   | Registro de peticiones explícito: `logging: { enabled: true, level: "info" }` en `MCPServer` (CLAUDE.md: «Configuración de seguridad siempre explícita»), y en producción, negarse a arrancar si `MCP_USE_LOG_LEVEL` tiene un valor distinto de `info`  | `index.ts`, `src/config/production-config.ts`, `docs/configuracion.md`                            | `test/config/production-config.test.ts`: con `NODE_ENV=production`, `MCP_USE_LOG_LEVEL=debug` y `trace` detienen el arranque; vacío o `info` lo permiten. `test/server-composition.test.ts` (o la prueba de composición que corresponda): el servidor declara `logging` con `info`                                                                    |
| 3   | Evento `limite_superado` con `nivel: "aviso"` y `limite` (`servidor`, `persona`, `escrituras_minuto`, `escrituras_dia`), sin persona ni petición, inyectando `InternalLog` como hacen ya `audited-tool.ts` y `tool-errors.ts`                                  | `src/http/rate-limit.ts`, `index.ts`                                                              | `test/http/rate-limit.test.ts`: al superar cada límite se escribe una sola entrada con su `limite`; la entrada no contiene el `subject`, el token ni el cuerpo; por debajo del límite no se escribe nada                                                                                                                                             |
| 4   | Vigilante: función pura que recibe líneas y devuelve recuentos por señal (con la lista de patrones), comparación con umbrales, mensaje de alerta solo con recuentos, y un punto de entrada que llama a `docker` y a la sonda y escribe el CSV               | `scripts/monitorizacion/senales.ts`, `scripts/monitorizacion/vigilar.ts`, `scripts/monitorizacion/avisar.ps1`, `tsconfig.json` (incluir `scripts/monitorizacion`) | `test/monitorizacion/senales.test.ts`: cuenta `POST /mcp 401` y no `GET /mcp 401`; cuenta 429, 5xx, `error_interno`, `token_rechazado` y `LOGIN_ERROR`; con líneas de ejemplo que contienen un token falso, un `username`, una IP y un `userId` sintéticos, ni los recuentos, ni el mensaje, ni la fila del CSV los contienen; cada umbral dispara justo en su valor y no uno por debajo |
| 5   | Superposición de pruebas con límites bajos para la prueba controlada (sección 5)                                                                                                                                                                         | `deploy/pruebas/docker-compose.alertas.yml`                                                       | Prueba en `test/deploy/`, como `test/deploy/zap-pruebas.test.ts`: solo afecta al servicio `app` y solo a los cuatro límites                                                                                                                                                                                                                       |
| 6   | (Opcional, configuración de seguridad) Rotación de registros en `deploy/docker-compose.yml` (`logging: driver: json-file`, `max-size`, `max-file`) y una fila en la política de retención                                                                  | `deploy/docker-compose.yml`, `docs/privacidad/politica-retencion.md`                              | `test/deploy/produccion-local.test.ts`: cada servicio declara rotación                                                                                                                                                                                                                                                                              |

Además, al terminar: actualizar `docs/runbooks/*` (las líneas «Pendiente (B1)»), `docs/configuracion.md` y el `## Log` de la parte. Pasar Snyk sobre el código nuevo (CLAUDE.md global).

### 4.1 Lo implementado y desviaciones

| #   | Estado                                    | Dónde                                                                                                                                                                       |
| --- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Hecho (`fd04627`)                         | `src/mcp/audited-tool.ts`                                                                                                                                                   |
| 2   | Hecho                                     | `index.ts` declara `logging: { enabled: true, level: "info" }`; `src/config/production-config.ts` detiene el arranque en producción si `MCP_USE_LOG_LEVEL` no está vacía ni vale `info` |
| 3   | Hecho                                     | `src/http/rate-limit.ts` escribe `{"evento":"limite_superado","nivel":"aviso","limite":…}` con `writeInternalLog`, una vez por respuesta 429                                |
| 4   | Hecho                                     | `scripts/monitorizacion/senales.ts` (lógica pura, con pruebas), `vigilar.ts` (E/S) y `avisar.ps1`                                                                           |
| 5   | Hecho                                     | `deploy/pruebas/docker-compose.alertas.yml`                                                                                                                                 |
| 6   | Pendiente del plazo que fije el responsable | —                                                                                                                                                                         |

Desviaciones respecto a la propuesta, comprobadas en el código de mcp-use 2.12.3 (`formatRequestLogLine` y `describeRequest` en `node_modules/mcp-use/dist/index-node.js`):

- **Las llamadas MCP con 401 no se registran como `POST /mcp 401`.** Cuando el cuerpo es JSON-RPC, el registrador escribe el método JSON-RPC en lugar del HTTP: `tools/call listar_tareas /mcp 401 client=unknown 1ms ERROR (HTTP 401)`. Solo un `POST` sin cuerpo JSON-RPC sale como `POST /mcp 401`. El vigilante cuenta **toda línea con 401 en `/mcp`** salvo la forma exacta del `healthcheck`, `GET /mcp 401 <n>ms`. La sonda HTTPS del vigilante también hace `GET /mcp` y queda excluida por la misma regla.
- **429 sin contar dos veces.** Cada 429 deja una línea del registrador y un evento `limite_superado`. La alerta usa el mayor de los dos recuentos, no la suma.
- **Autenticación sí suma**, como proponía la sección 2.2: un token presente pero inválido deja una línea 401 y además un `token_rechazado`, así que cuenta dos veces. Por eso el caso 6 de la prueba controlada espera «12 o más».
- **`docker logs` sin `--timestamps`.** El vigilante solo cuenta líneas dentro de la ventana de `--since` y no necesita la hora de cada una.
- **`MCP_USE_LOG_LEVEL` en producción solo admite el valor exacto `info`** (o no fijarla). mcp-use pasa el valor a minúsculas, así que `INFO` sería equivalente, pero se rechaza para no admitir variantes.
- **El evento `limite_superado` se inyecta con un parámetro opcional** de las tres funciones de `rate-limit.ts`, que por defecto usa `writeInternalLog` (como `tool-errors.ts`). `index.ts` no necesita pasarlo.
- **`docs/configuracion.md` no se ha tocado** en esta tarea, porque otra tarea la estaba editando a la vez. Falta añadir allí la fila de `MCP_USE_LOG_LEVEL`.

Riesgo residual: en las líneas del registrador, el «sujeto» (nombre de herramienta) y el `client=` los elige quien llama, y el registrador anota la petición antes de comprobar el token. Alguien sin token podría disfrazar el estado de **su propia** línea o inventar uno. Cada línea cuenta una sola vez, y un JSON incrustado en el sujeto no se toma como evento interno. Los eventos `token_rechazado`, `error_interno` y `limite_superado` los escribe el propio código y son la parte fiable de la señal.

### 4.2 Cómo ejecutar el vigilante

Requisitos: el Node de Windows (22.18 o posterior; el equipo tiene 22.20.0, que ejecuta TypeScript directamente, verificado), Docker Desktop en marcha y el proyecto elegido arrancado. Desde Git Bash, en la raíz del repositorio:

```
node scripts/monitorizacion/vigilar.ts --proyecto mcp-app-pruebas --simulacro
```

Opciones:

| Opción                 | Valor por defecto           | Qué hace                                                                                                                                                      |
| ---------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--proyecto`           | **ninguno: obligatoria**    | `mcp-app-produccion` o `mcp-app-pruebas`. Sin valor por defecto, para que una prueba no caiga nunca en la producción local                                     |
| `--ventana`            | `5m`                        | Ventana de `docker logs --since` (número y `s`, `m` o `h`)                                                                                                     |
| `--dir`                | `C:/mcp-app-monitorizacion` | Carpeta del CSV (`recuentos-<proyecto>.csv`) y de la raíz pública de la autoridad local de Caddy (`caddy-raiz-<proyecto>.crt`). Se niega a escribir dentro del repositorio |
| `--umbrales`           | los de la sección 2.2       | JSON con los umbrales que cambian, por ejemplo `{"loginError": 3}`. Claves: `errores5xx`, `respuestas429`, `escriturasDia`, `autenticacion`, `loginError`; enteros positivos |
| `--simulacro`          | desactivado                 | Muestra la fila de recuentos y las alertas, pero no escribe el CSV ni avisa                                                                                   |

Qué hace en cada ejecución:

1. lee `docker logs --since <ventana>` de `<proyecto>-app-1` y `<proyecto>-keycloak-1`;
2. lee `docker inspect --format` de `caddy`, `app`, `keycloak` y `db`: solo el estado y la salud, nunca el JSON completo, que incluye las variables de entorno;
3. copia la raíz de la autoridad local del Caddy del proyecto, como `scripts/pruebas/zap-api.sh`, y hace `GET https://localhost/mcp` verificando TLS con ella; espera 401;
4. cuenta las señales y las compara con los umbrales;
5. si no es un simulacro, añade una fila al CSV y, si hay alertas, lanza `avisar.ps1`.

En la consola solo aparecen la cabecera del CSV, la fila de recuentos y las alertas (nombres de señales y números). Un error inesperado sale como «El vigilante no pudo completar la evaluación.», sin detalle.

`avisar.ps1` se lanza con `powershell.exe -ExecutionPolicy Bypass -File …`. Ese ajuste vale solo para ese proceso y ese script del repositorio; no cambia la política de ejecución del equipo. El script intenta una notificación de Windows y, si falla, usa `msg.exe`. En esta sesión se ejecutó una vez con un mensaje de prueba y terminó sin error; que la notificación se viera en pantalla lo confirma el responsable.

### 4.3 Registrar la tarea programada (lo hace el responsable)

En una ventana de PowerShell **sin** elevar, con el usuario que trabaja en el equipo. La tarea vigila la producción local cada 5 minutos y solo se ejecuta con la sesión iniciada, porque las notificaciones necesitan el escritorio del usuario:

```powershell
$accion = New-ScheduledTaskAction -Execute 'C:\Program Files\nodejs\node.exe' `
  -Argument 'C:\dev_spec\MCP_APP\scripts\monitorizacion\vigilar.ts --proyecto mcp-app-produccion' `
  -WorkingDirectory 'C:\dev_spec\MCP_APP'
$disparador = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$ajustes = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 2) `
  -MultipleInstances IgnoreNew -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'MCP App - vigilante' -Action $accion -Trigger $disparador `
  -Settings $ajustes -Principal $principal
```

Comprobaciones (no verificadas en este equipo; se hacen al registrarla):

- `Get-ScheduledTaskInfo -TaskName 'MCP App - vigilante'`: `LastTaskResult` debe ser 0 tras la primera ejecución.
- Tras 5 minutos aparece una fila nueva en `C:\mcp-app-monitorizacion\recuentos-mcp-app-produccion.csv`.
- Es posible que una ventana de consola aparezca un instante en cada ejecución.

Para pausarla: `Disable-ScheduledTask -TaskName 'MCP App - vigilante'`. Para quitarla: `Unregister-ScheduledTask -TaskName 'MCP App - vigilante'`.

La tarea vigila solo la producción local. Durante la prueba controlada, con la producción apagada, se pausa y el vigilante se ejecuta a mano contra `mcp-app-pruebas` (sección 5).

## 5. Prueba controlada

Siempre en el entorno de pruebas (`mcp-app-pruebas`), **nunca en la producción local**, que debe estar apagada (comparten puertos). Abreviatura `dcp` de `docs/runbooks/README.md`, pero con la superposición de alertas en lugar de la de ZAP:

```
dcpa() { docker compose -p mcp-app-pruebas --env-file /c/mcp-app-pruebas/.env.pruebas -f deploy/docker-compose.yml -f deploy/pruebas/docker-compose.alertas.yml "$@"; }
```

Límites propuestos para la superposición: general 10/min, por persona 5/min, escrituras 2/min y 5/día. Con los de ZAP (100000) no se puede provocar un 429.

El token se obtiene como en `scripts/pruebas/zap/preparar.py` (cliente `zap-pruebas`, L4). Se guarda en una variable y nunca se muestra. El comando exacto está **pendiente de escribir y verificar**. Solo se usan los usuarios ficticios pepe y luis.

Preparación:

1. Pausar la tarea programada (`Disable-ScheduledTask -TaskName 'MCP App - vigilante'`) y apagar la producción local.
2. Arrancar el entorno de pruebas con `dcpa up -d`, que usa `deploy/pruebas/docker-compose.alertas.yml` en lugar de la superposición de ZAP.
3. Tras cada paso de la tabla, ejecutar el vigilante a mano con una carpeta de evidencias propia (en Git Bash, desde la raíz del repositorio):

```
node scripts/monitorizacion/vigilar.ts --proyecto mcp-app-pruebas --dir C:/mcp-app-monitorizacion/prueba-AAAAMMDD
```

«Servicio caído» exige dos evaluaciones seguidas: en los pasos 1 y 2 se ejecuta dos veces.

Al terminar, volver a arrancar las pruebas sin `docker-compose.alertas.yml`, arrancar la producción local y reactivar la tarea (`Enable-ScheduledTask -TaskName 'MCP App - vigilante'`).

| #   | Señal                    | Cómo se provoca                                                                                                                                                                                                       | Alerta esperada                                       | Vuelta al estado normal                                                                                     |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | Salud                    | `dcpa stop keycloak`                                                                                                                                                                                                  | «Servicio caído: keycloak» en la segunda evaluación   | `dcpa start keycloak` y esperar a `healthy`                                                                 |
| 2   | Salud y 5xx en el borde  | `dcpa stop app`; la sonda recibe 502 de Caddy                                                                                                                                                                         | «Servicio caído: app» y 5xx en la sonda               | `dcpa start app`                                                                                            |
| 3   | 5xx interno              | `dcpa stop db` y una llamada a `listar_tareas` con el token de pepe                                                                                                                                                   | «5xx: 1» (evento `error_interno`)                     | `dcpa start db`; comprobar que la aplicación vuelve a responder                                             |
| 4   | 429                      | Diez `POST /mcp` de `tools/list` con el token de pepe en menos de un minuto (supera 5/min por persona)                                                                                                                | «429: 5» o más; con el cambio 3, `limite: persona`    | Esperar un minuto                                                                                           |
| 5   | 429 del límite diario    | Seis llamadas a `crear_tarea` con el token de pepe, espaciadas para no tocar el límite por minuto                                                                                                                     | «429 de escrituras diarias: 1» a la primera           | `dcpa restart app` (los contadores están en memoria); borrar las tareas de prueba                          |
| 6   | Fallos de autenticación  | Doce `POST /mcp` con `Authorization: Bearer x` y sin cabecera                                                                                                                                                         | «Autenticación: 12» o más (un token inválido cuenta dos veces, sección 4.1) | Ninguna                                                                                                     |
| 7   | Inicio de sesión fallido | Seis inicios de sesión de pepe con una contraseña errónea en la página de Keycloak de pruebas                                                                                                                          | «Inicios de sesión fallidos: 6»                       | Si la protección contra fuerza bruta bloquea a pepe, desbloquearlo con el «bloque kcadm» (acción no verificada en este stack) |

Evidencias:

- **Qué se guarda.** Las filas del CSV de recuentos y una captura de cada notificación, que solo muestra el nombre de la señal y el número. Van fuera del repositorio, por ejemplo en `C:\mcp-app-monitorizacion\prueba-AAAAMMDD\`.
- **Qué se registra.** En el `## Log` de la parte: la hora UTC de cada paso, la señal provocada, la alerta recibida y el nombre del fichero de evidencia.
- **Qué no se guarda.** Ni líneas de registro, ni tokens, ni la salida de Keycloak. Las capturas no muestran el fichero de secretos ni la terminal con el token.
- **Prueba negativa.** Una ventana de 5 minutos de uso normal del widget, sin ninguna alerta.

## 6. Decisiones del responsable

Tomadas en L13: opción A, corrección 1, cambios 2 a 5 y los umbrales como punto de partida. Pendientes: el plazo de la rotación de registros (cambio 6), el registro de la tarea programada y el momento de la prueba controlada.

1. **Opción.** Aprobar la opción A, o elegir otra.
2. **Cambios en el equipo.** Aprobar la tarea programada de Windows y la carpeta de evidencias fuera del repositorio. No hay herramientas ni imágenes nuevas en la opción A.
3. **Hallazgo de `auditoria_fallida`.** Aprobar la corrección 1. Alternativa: sustituir `subject` por el alias, que exige una consulta más en un camino que ya está fallando.
4. **Configuración de seguridad.** Aprobar el cambio 2 (registro explícito y `MCP_USE_LOG_LEVEL`), la superposición del cambio 5 en el entorno de pruebas y, si se quiere, la rotación de registros del cambio 6 con su plazo.
5. **Umbrales.** Aceptar los umbrales de la sección 2.2 como punto de partida.
6. **Presencia.** Fijar un momento para la prueba controlada (L9: requiere la presencia del responsable).

Si se eligiera la opción B o la C: aprobar cada imagen con su versión y digest de la sección 3, la salida a Internet o el receptor de avisos que necesite, y los secretos nuevos.

## 7. Relación con los runbooks

| Runbook y punto «Pendiente (B1)»                                                                                                                                                         | Señal que lo cubre                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Abuso de capacidad](runbooks/abuso-de-capacidad.md), «la aplicación no registra las respuestas 429 y Caddy no tiene registro de accesos; las alertas de picos de 429 y 5xx llegan con B1» | Pico de 429 (registrador de mcp-use y, con el cambio 3, `limite_superado`) y pico de 5xx. No hace falta registro de accesos en Caddy (sección 3, opción A)              |
| [Abuso de capacidad](runbooks/abuso-de-capacidad.md), sección «Pendiente»: «registro y alertas de 429, 5xx y fallos de autenticación»                                                     | Las tres alertas de la sección 2.2                                                                                                                                       |
| [Pérdida de datos](runbooks/perdida-de-datos.md), «la comprobación de salud y las alertas de errores 5xx avisarán de una base caída»                                                      | Servicio caído (`db`) y pico de 5xx (`error_interno`, `error_pool_base_de_datos`). Una base caída da `error_interno` dentro de un 200, no un 5xx HTTP                  |
| [Secreto filtrado](runbooks/secreto-filtrado.md), «alertas de fallos de autenticación»                                                                                                   | Fallos de autenticación: `token_rechazado`, `POST /mcp 401` y `LOGIN_ERROR` de Keycloak                                                                                 |
| [Token comprometido](runbooks/token-comprometido.md), «alertas automáticas ante picos de fallos de autenticación»                                                                         | Fallos de autenticación. Un token robado y válido no produce fallos: esta alerta detecta intentos, no el uso de un token legítimo                                       |
| [Token comprometido](runbooks/token-comprometido.md), «el realm no guarda eventos de inicio de sesión de Keycloak» (sin tarea)                                                            | No lo cubre B1: el vigilante solo cuenta `LOGIN_ERROR`. Guardar eventos en la base de Keycloak almacenaría nombre de usuario e IP y necesita un plazo de retención propio |
| [Fuga contextual a la IA](runbooks/fuga-contextual-ia.md), «las alertas no detectan fugas de contenido»                                                                                  | Fuera de alcance: ninguna señal de B1 mira contenido, y no debe hacerlo                                                                                                  |
| [Compromiso de skill o CI](runbooks/compromiso-skill-ci.md), «las alertas no cubren la cadena de suministro»                                                                             | Fuera de alcance: lo cubren B2, la CI y la revisión                                                                                                                      |

## Nota de la Parte 12 (2026-11-26)

Afecta a la fila «Auditoría de escrituras» de la tabla de fuentes, que se deja tal como estaba:

- Las herramientas de escritura que auditan son ahora **diez**, no seis: se añaden `iniciar_tarea`, `parar_tarea`, `corregir_sesion` y `anular_sesion` (`src/mcp/audited-tool.ts`, `src/http/rate-limit.ts`).
- El **recurso** de cada entrada es el campo `id`, `sesion_id` o `tarea_id` de los argumentos, y `sesion` entre lo creado. Siguen siendo identificadores, nunca nombres ni textos de tareas.
- Las correcciones y anulaciones escriben además en `app.audit_changes` (recurso `sesion`) con los instantes anterior y nuevo; esa tabla tampoco la usa la monitorización.
- Las señales y los umbrales de este documento **no se han cambiado** y no hay una señal nueva para los cronómetros olvidados (más de 10 horas): solo se avisa en los widgets. El hallazgo de `auditoria_fallida` y su propuesta de corrección siguen como estaban; no se ha comprobado aquí si se aplicó.

## Nota de la Parte 13 (2026-11-26)

Afecta a la tabla de fuentes y a la fila «Auditoría de escrituras», que se dejan tal como estaban:

- **Límites.** `generar_informe` y `descargar_informe` están en `WRITE_TOOLS` (`src/http/rate-limit.ts`): cuentan en los límites de escrituras por minuto y por día aunque no escriben datos del usuario, porque son sensibles (datos de varios técnicos) y costosas (leen un año de sesiones y construyen un libro en memoria). Un rechazo por esos límites sale con los mismos motivos cerrados de la sección 2.3; **no hay un motivo nuevo**.
- **Auditoría de exportaciones.** Cada generación y cada descarga escriben una fila en `app.audit_changes` (acción `consultar_detalle`, recurso `consulta`, identificador `informe:AAAA-MM`, motivo fijo `Informe mensual: generar` o `Informe mensual: descargar`). El detalle está en `docs/privacidad/informe-parte-13.md`. Son identificadores, mes, ámbito, filtros y totales: nunca filas, nombres ni el archivo. Esa tabla **no la usa la monitorización**.
- **Sin señal nueva.** No hay una señal ni un umbral para un volumen anormal de informes por persona; el control es el límite de frecuencia más la auditoría revisada a mano. Es un hueco conocido (AM-50 en `docs/amenazas.md`).
- **Límites del propio informe** (50 000 filas, 50 columnas, 10 hojas, 32 767 caracteres por celda) se rechazan con un mensaje claro para quien lo pide; no se ha comprobado aquí si el registro interno de errores deja constancia de ellos.
- **No comprobado:** el rendimiento y el consumo de memoria con 50 000 filas reales.
