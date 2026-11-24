# Parte 8: Contenedores y despliegue

Objetivo: el servidor usa PostgreSQL de verdad, se empaqueta en una imagen mínima y sin privilegios y se publica detrás de un proxy con HTTPS en el equipo local, con copias cifradas y restauración probada. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 8», refuerzos V3 y V4; bloque D de la instalación).
Rama: `stacked-to-main` en tres PR: A `parte-08/postgres` (A1–A6), B `parte-08/imagen` (B1–B4), C `parte-08/produccion-local` (C1–C4). La PR D (servidor remoto) queda fuera de esta parte (L2). Ejecutor de pruebas: Vitest. Paradas al final de cada PR y en las decisiones bloqueantes (L2).
Estado: plan aprobado (L2); PR A mergeada (#37); PR B mergeada (#38); PR C cerrada en `parte-08/produccion-local`, pendiente de push y merge (L25).

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «El servidor se empaqueta en una imagen Docker mínima y sin privilegios, y se publica detrás de un proxy con HTTPS, primero en tu equipo y después en un servidor remoto.»
- **S2 — Tareas y comprobaciones (literal).**
  1. «Dockerfile multietapa con imagen base de versión fijada, usuario sin privilegios y sistema de ficheros de solo lectura salvo el volumen de datos.»
  2. «.dockerignore que excluya .env, pruebas, node_modules locales y Git.»
  3. «Análisis de la imagen con Trivy en CI: falla con vulnerabilidades altas o críticas.»
  4. «docker-compose de producción: proxy con HTTPS como único puerto expuesto; la aplicación solo accesible desde el proxy.»
  5. «Secretos por variables de entorno o gestor de secretos, nunca dentro de la imagen.»
  6. «Configuración de producción: orígenes permitidos, dominio público del servidor y el dominio que Claude calcula para el widget a partir de la URL del servidor.»
  7. «Copia de seguridad diaria de la base de datos y prueba de restauración.»
  8. «Servidor remoto: cortafuegos con solo SSH, 80 (únicamente para redirigir a HTTPS y renovar certificados) y 443 abiertos, acceso SSH solo con clave, actualizaciones automáticas de seguridad. Referencia: CIS Benchmarks de Docker y del sistema operativo.» **Fuera de esta parte (L2).**
- **S3 — Pasos del prompt (literal).** «Pasos (detente al final de cada uno y explícame qué protege): 1. Dockerfile multietapa: imagen base con versión fijada, npm ci, usuario sin privilegios, sistema de ficheros de solo lectura salvo el volumen de datos, healthcheck. Crea .dockerignore. 2. Añade a la CI el análisis de la imagen con Trivy, fallando con vulnerabilidades altas o críticas. 3. docker-compose de producción con Caddy como proxy HTTPS; la aplicación solo accesible desde el proxy. 4. Configuración de producción por variables de entorno: orígenes permitidos, URL pública y lo que requiera Claude para el dominio del widget. Valídala al arrancar. 5. Script de copia de seguridad de PostgreSQL (pg_dump, copias cifradas) y procedimiento de restauración. Demuéstrame que funciona. 6. Lista de comprobación para preparar el servidor remoto (cortafuegos, SSH con clave, actualizaciones automáticas) basada en los CIS Benchmarks, explicada paso a paso.» «No incluyas secretos en ningún fichero. Antes de usar una imagen base, dime cuál y por qué.» El paso 6 queda fuera de esta parte (L2).
- **S4 — Criterios de aceptación (literal).** «El contenedor se ejecuta como usuario sin privilegios (comprobado con docker inspect).» «Trivy no reporta vulnerabilidades altas ni críticas.» «Solo el proxy es accesible desde fuera; HTTP redirige a HTTPS.» «Has restaurado una copia de seguridad con éxito.» «El servidor remoto responde a Claude web como conector personalizado.» (fuera de esta parte, L2) «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte.»
- **S5 — Refuerzo V4 (literal).** «La relación alias-identidad reside en almacén restringido. [V5] Se usa PostgreSQL con roles separados (D6): el rol de base de datos de la aplicación no puede leer la tabla de correspondencias de identidad.» «Cifrado, copias y recuperación mantienen unicidad, no reutilización e integridad de alias; documentar proveedores de host/modelo, regiones y transferencias antes de producción.»
- **S6 — Refuerzo V3 (literal).** «Crear inventario de procesadores, subprocesadores, rutas de datos al proveedor de IA y almacenamiento/cachés del host; alojar en UE no basta por sí mismo para demostrar ausencia de transferencias internacionales.» «Separar entornos, identidades, claves, backups y telemetría de producción y pruebas. Cifrar datos y copias según riesgo y probar recuperación y borrado.» «No desplegar con datos reales sin revisión de los flujos externos y contratos que correspondan.»
- **S7 — Requisitos de la matriz V4 (V4.9: «ALIAS-004, ALIAS-007, PRIV-002»).** ALIAS-004 «Tabla de correspondencias restringida — Intentar acceso con credencial operativa y token MCP — 0 lecturas/escrituras indebidas»; ALIAS-007 «Restauración consistente — Restaurar backup y comparar enlaces/alias — 0 reasignaciones; integridad mantenida»; PRIV-002 «Supresión y copias — Ejercicio con datos sintéticos, backups y caché — Resultado según retención publicada» (partes 8/9).
- **S8 — Pendientes de partes anteriores que se cierran aquí** (supuestos de implementación registrados en sus partes, no requisitos nuevos del plan):
  - Conectar PostgreSQL: repositorio, traductor de identidad y auditoría en memoria «hasta la Parte 8» (Parte 4 D-2, Parte 6 L17, Parte 7 D-2).
  - Auditoría (Parte 6, L17 y aviso A2): retirar al rol de la aplicación `DELETE` sobre `app.audit_events` y `EXECUTE` sobre `app.purge_audit_events`.
  - Mensajes genéricos en los 401 y 403 de mcp-use (Parte 7, aviso 2 del verificador de la PR B).
  - CSP real con `mcp-use build`/`start`, `frame-ancestors` y `Content-Disposition` (Parte 4 RP-1; ASVS 14.4.2, 14.4.3 y 14.4.7 de la Parte 6); nunca `mcp-use dev` ni `--with-inspector` en producción (Parte 1).
  - Revisar `trust` de la base de pruebas: no debe existir fuera de desarrollo (Parte 3, RP-1).
  - Proveedor de alojamiento en la matriz de proveedores: «A decidir en la Parte 8»; con la PR D fuera, se registra como pendiente.

## Tasks

| ID | Specs | Ruta | Tarea | Estado | Commit |
| --- | --- | --- | --- | --- | --- |
| A1 | S8 | inline | Configuración de la base por variables de entorno, validada con Zod (un usuario por rol) | hecho (L3) | `d0f7ee8` |
| A2 | S5, S8 | inline | Comando de migraciones con el rol de migraciones y el de identidad (L4) | hecho (L4) | `8f0b1f7` |
| A3 | S5, S7 ALIAS-004, S8 | inline | `index.ts` con los adaptadores PostgreSQL de tareas, identidades y auditoría | hecho (L6) | `ff17ab4` |
| A4 | S8 | inline | Auditoría: sin `DELETE` ni purga para el rol de la aplicación | hecho (L5) | `7153bb5` |
| A5 | S8 | inline | Mensajes genéricos en los 401 y 403 | hecho (L7) | `39de424` |
| A6 | S7, S8 | inline | Cierre de la PR A: matriz, Snyk, verificador, revisión, entrega | hecho (L8–L10) | `b3f704f`, `0bf2314`, este commit |
| B1 | S2.1, S2.2, S3.1, S4 | inline | Dockerfile multietapa y `.dockerignore` (imagen base: aprobación) | hecho (L11, L12) | `090c746` |
| B2 | S8 | inline | CSP de producción, `frame-ancestors` y `Content-Disposition` con la imagen real | hecho (L13) | `864b42f` |
| B3 | S2.3, S3.2, S4 | inline | Trivy en la CI (toca CI: aprobación) | hecho (L14) | `31222c9` |
| B4 | S4 | inline | Cierre de la PR B | hecho (L15, L16) | `2b0fd56`, este commit |
| C1 | S2.4, S3.3, S4, S6 | inline | docker-compose de producción en `deploy/`: Caddy (HTTPS en `https://localhost`, consola de Keycloak bloqueada), app, Keycloak de producción en `/auth`, PostgreSQL con 4 roles, servicio `migrate`, red interna; secretos en `.env.produccion` generado por script (L17) | hecho (L20) | este commit |
| C2 | S2.5, S2.6, S3.4 | inline | Validación de producción al arrancar (`NODE_ENV=production`: sin memoria, emisor, recurso y orígenes `https`) y widget compilado en línea (`mcp-use build --inline`, sin CORS) (L17) | hecho (L18, L19) | `add24bb`, este commit |
| C3 | S2.7, S3.5, S4, S5, S7 ALIAS-007 y PRIV-002 | inline | Copias `pg_dump` cifradas con `gpg` de clave pública (sin dependencias nuevas), carpeta fuera del repositorio, 7 últimas; restauración demostrada con ALIAS-007 y PRIV-002 (L17) | hecho (L21, L22; PRIV-002 en C4) | `5162792` |
| C4 | S6, S8 | inline | Separación de entornos, inventario de proveedores, prueba manual con pepe y luis por `https://localhost/mcp` y cierre de la PR C | hecho (L22, L23) | este commit |

Previsión: unas 1.800 líneas en total, por encima de 400, así que se entrega en tres PR encadenadas a `main`, como la Parte 7 (L2).

## Log

- **L1 (2026-11-23, petición del responsable, literal):** «Hecho, empieza con el plan de la Parte 8».
- **L2 (2026-11-23, plan aprobado, literal):** «Apruebo sin la PR D». La pregunta era: «¿Apruebas el plan de la Parte 8 (PR A: PostgreSQL real; PR B: imagen y Trivy; PR C: producción local con Caddy y copias cifradas; PR D: servidor remoto)? La duda principal es la PR D: necesita que contrates un VPS en la UE y un dominio.» La opción decía: «Se hacen A, B y C. El servidor remoto y el criterio de Claude web quedan registrados como pendientes para más adelante (por ejemplo, junto a la Parte 9).»
  - Antes del plan, un explorador de solo lectura mapeó el plan, las decisiones V5, el prompt maestro V4.10 y los pendientes de las Partes 1 a 7. Comprobación propia: `index.ts` usa todavía los adaptadores en memoria.
  - Corrección propia: un mensaje anterior llamó a la Parte 8 «PostgreSQL de verdad»; según el plan es «Contenedores y despliegue», y conectar PostgreSQL es un pendiente de partes anteriores (S8).
  - Paradas: al final de cada PR y en las decisiones bloqueantes. La Parte 8 no está en la lista de paradas por ciclo de CLAUDE.md.
  - Aprobaciones previstas: `.devcontainer/` (A2), imagen base (B1), CI (B3), herramienta de cifrado (C3). Docker y `docker inspect` los ejecuta el responsable en Windows: el contenedor de desarrollo no tiene acceso a Docker.
- **L3 (2026-11-23, decisión del responsable, literal):** «Variable explícita (Recomendado)». La opción decía: «PERSISTENCE=postgres|memory, obligatoria y validada con Zod, sin valor por defecto. postgres exige las variables de la base; memory solo para pruebas y demos, y la configuración de producción (C2) la rechaza. Las 14 pruebas siguen rápidas y aisladas; los adaptadores PostgreSQL ya tienen sus pruebas de integración, y se añade una de extremo a extremo con PostgreSQL.»
  - **A1** (RED → GREEN): `src/config/database-config.ts`, con `loadPersistenceConfig`. `PERSISTENCE` es obligatoria (`memory` o `postgres`). Con `postgres` exige `DB_HOST`, `DB_PORT`, `DB_NAME`, `APP_DB_USER`, `APP_DB_PASSWORD`, `IDENTITY_DB_USER` e `IDENTITY_DB_PASSWORD`, sin valores por defecto, y da una conexión por rol. Valida el nombre de máquina, el puerto (1–65535), los identificadores de PostgreSQL y la longitud de las contraseñas. Los dos usuarios tienen que ser distintos (D6). El error nombra la variable y nunca repite el valor.
  - 26 pruebas. Control negativo: sin la regla de los usuarios distintos, falla la prueba de D6.
  - Todavía no lo usa `index.ts` (A3).
- **L4 (2026-11-23, decisión del responsable sobre A2 y A4, literal):** «Apruebo (Recomendado)». La pregunta era: «¿Apruebas el diseño de A2/A4: sin credenciales de base en el contenedor de desarrollo (PostgreSQL real solo en el compose de producción de la PR C), comando de migraciones aparte, migración 004 que retira DELETE y la ejecución de la purga al rol de la aplicación, y el cambio de una línea en .devcontainer/postgres/init/02-test-database.sql (quitar DELETE de los privilegios por defecto de test_app)?» La opción decía: «Se mantiene el control de la Parte 0 (el agente no tiene credenciales de la base) y la aplicación queda con solo SELECT, INSERT y UPDATE. El cambio de .devcontainer es solo esa línea.»
  - Hallazgos previos: nadie usa la base de desarrollo `mcp_app`; el borrado de tareas es lógico (`UPDATE`), así que la aplicación no necesita `DELETE`; PostgreSQL da `EXECUTE` sobre las funciones a `PUBLIC` por defecto.
  - **A2** (RED → GREEN):
    - `loadMigrationConfig` pide `MIGRATOR_DB_*` e `IDENTITY_DB_*`, que tienen que ser usuarios distintos, y no pide las credenciales de la aplicación.
    - `migrateAll` aplica `migrations/app` con el rol de migraciones y `migrations/identity` con el de identidad; la segunda ejecución no aplica nada.
    - `migrate-cli.ts` (`npm run migrate`) muestra qué aplicó. Ante un error da un mensaje genérico con, como mucho, el código de PostgreSQL.
  - Pruebas: configuración (12 más), integración de `migrateAll` (2) y del comando como proceso (4). Control negativo: si el comando vuelca el mensaje de PostgreSQL, falla la prueba del rol inexistente. Antes, una versión más floja solo probaba «la base no responde», cuyo mensaje no tiene datos; se reforzó.
- **L5 (2026-11-23, A4: el rol de la aplicación no borra ni purga):** RED → GREEN.
  - Pruebas nuevas: la aplicación recibe `42501` (permiso denegado) al borrar auditoría, tareas o usuarios y al ejecutar la purga. Una tabla nueva del rol de migraciones no le da `DELETE`. El dueño sigue frenado por el trigger al borrar usuarios (`P0001`). La purga por retención la hace el dueño del esquema.
  - Migración `migrations/app/004-restrict-app-role.sql`, ejecutada por el dueño del esquema y sin depender del nombre de los roles: retira `DELETE` a todo rol que no sea el dueño, en las tablas existentes y en los privilegios por defecto, y retira a `PUBLIC` el `EXECUTE` de `app.purge_audit_events`.
  - `.devcontainer/postgres/init/02-test-database.sql`: la línea aprobada en L4 (los privilegios por defecto de `test_app` sin `DELETE`), para las bases nuevas y la CI. Diff mostrado antes del commit.
  - Suite: 803 pruebas; lint y tipos sin errores.
- **L6 (2026-11-23, A3: el servidor con PostgreSQL):** RED → GREEN.
  - `src/persistence/create-persistence.ts`. Con `memory`, los adaptadores en memoria. Con `postgres`, un pool por rol: tareas y auditoría con el de la aplicación, identidades con el de identidad. Los errores de un pool van al registro interno con el rol y el código, nunca el mensaje. Tiempo máximo de conexión: 10 s.
  - `index.ts` usa `loadPersistenceConfig` y `createPersistence`. Las migraciones no las ejecuta el servidor (`npm run migrate`).
  - `LOCAL_DEMO_DATA=true` con `postgres` impide arrancar («El servidor no está configurado: LOCAL_DEMO_DATA.»), para no sembrar tareas ficticias en una base real ni ignorar la opción en silencio.
  - Las pruebas que arrancan `index.ts` reciben `PERSISTENCE=memory` en `entornoOAuthDePrueba`.
  - Prueba nueva de extremo a extremo (`test/persistence/server-postgres.integration.test.ts`): con PostgreSQL, crear una tarea deja la identidad en `identity.identities`, la tarea en `app.tasks` con ese propietario y la auditoría en `app.audit_events`; otra persona no la ve. Control negativo: con el repositorio en memoria, falla.
  - Suite: 808 pruebas; lint y tipos sin errores.
- **L7 (2026-11-23, A5: mensajes genéricos en los 401):** RED → GREEN.
  - Hallazgo en mcp-use 2.12.3: el 401 y el 403 copian el mensaje del error del verificador en `error_description` y en `WWW-Authenticate`. Los fallos de jose ya salen como «JWT verification failed», con el motivo real en `cause`, pero otros salían concretos («Token audience does not include the protected resource», «Missing or expired exp claim»…).
  - `createAccessTokenVerifier` envuelve `verifyAccessToken`: un error con código OAuth sale con el texto fijo «Invalid access token» (en ASCII, porque mcp-use sustituye en la cabecera lo que no lo es), en el mismo objeto de error. El motivo concreto va al registro interno (`token_rechazado`, código y motivo, nunca el token). Sin dependencias nuevas.
  - Pruebas: los 13 tokens inválidos de C3 responden igual en el cuerpo y en la cabecera; el registro interno lleva el motivo («unexpected "iss" claim value») y no el token. La prueba encontró que, sin leer `cause`, el registro solo decía «JWT verification failed»; corregido.
  - **Residuo aceptado:** lo que mcp-use rechaza después del verificador responde con sus propios textos fijos, sin datos: un `sub` vacío da «Token identity mapping failed» (`mapAuthInfo`), y también «Missing Authorization header» e «Insufficient scope» (403). Unificarlos exigiría importar su clase de error (`@modelcontextprotocol/server`, dependencia indirecta). Queda documentado en una prueba propia y en `docs/caducidad-y-revocacion.md`.
  - Suite: 809 pruebas; lint y tipos sin errores.
- **L8 (2026-11-23, A6: cierre de la PR A, primera parte):**
  - `docs/configuracion.md` (nuevo): todas las variables del servidor, de la persistencia y de las migraciones. La guía de la Parte 7 arranca con `PERSISTENCE=memory`; las de las Partes 4 y 6 ya eran históricas (`LOCAL_OWNER_ID`).
  - Matriz: ALIAS-004 «Parcial (Parte 8)», con el servidor real contra la base de pruebas; la base de producción local llega en la PR C. ALIAS-006 «Parcial (Partes 6 y 8)», con la auditoría en PostgreSQL y sin borrado para la aplicación.
  - Snyk Code: 0 hallazgos en `src/`. Cuatro nuevos de severidad baja («contraseñas fijas» sintéticas en `test/config/database-config.test.ts`), corregidos generándolas en cada ejecución; nuevo análisis de `test/config`: 0. Siguen los cuatro de pruebas anteriores, ya aceptados en la Parte 7.
- **L9 (2026-11-23, A6: verificador independiente de la PR A):** revisó `main..b3f704f` con sondas sobre la base de pruebas (dentro de transacciones deshechas). **Sin bloqueos**: puntos 1, 2, 4, 5, 7 y 8 cumplidos; 3 y 6, con avisos. Confirmó que el rol de la aplicación no tiene `DELETE`, `TRUNCATE` ni la purga, y reprodujo el control negativo de L6.
  - **Corregidos en una sola tanda** (RED → GREEN):
    - **ADV-3** (anterior a la PR, pero en el centro de A4): el rol de la aplicación podía insertar y actualizar en `app.schema_migrations`, y con eso marcar como aplicada una migración futura y saltársela. Migración `005-restrict-app-role-more.sql`: solo el dueño escribe en esa tabla.
    - **ADV-2:** la 005 también retira `TRUNCATE` y limpia los privilegios por defecto concedidos a `PUBLIC`, que la 004 se saltaba.
    - **ADV-1:** la CI crea la base ya limpia, así que la limpieza de la 004 no se ejercitaba nunca. Prueba nueva: ensucia los permisos dentro de una transacción que se deshace, ejecuta la 004 y la 005 y comprueba que no queda nada. Control negativo: si la 005 vuelve a saltarse `PUBLIC`, falla.
    - **ADV-6:** el comando de migraciones atiende los errores de sus pools con un mensaje genérico.
    - **Docs:** `LOCAL_DEMO_DATA` no se valida con Zod (se aclara en `docs/configuracion.md`), y faltaba un punto en la fila ALIAS-006.
    - **Precisión sobre L7:** de los textos fijos residuales de mcp-use, solo el del `sub` vacío lo fija una prueba; «Missing Authorization header» e «Insufficient scope» se citan por lectura del código.
  - **Aceptados:** ADV-4, `LOCAL_DEMO_DATA=1` se ignora con PostgreSQL, igual que ya pasaba con memoria; ADV-5, un token rechazado puede dejar hasta tres líneas `token_rechazado` por petición, con el volumen limitado por los cupos.
- **L10 (2026-11-23, A6: revisión de Gentle-AI y entrega de la PR A):** evaluación de riesgo alto (25 ficheros, 1127 líneas; autenticación en `src/auth/oauth-provider.ts`). El responsable eligió «Revisar este cambio». Lineage `review-b39569b3d0ae9ca5`, lentes risk, resilience y reliability, después de las correcciones de L9 → `approved` → `acknowledge-approved` → `acknowledged`.
  - La revisión dejó avisos no bloqueantes («advisory findings»). Error propio: la salida se recortó al mostrarla y no se conservaron enteros; Gentle-AI no ofrece un comando para volver a leerlos. No impiden la aprobación.
  - Entrega: bundle `.bundles/parte-08-a.bundle` (`main..parte-08/postgres`). El push y la PR los hace el responsable.
- **L11 (2026-11-23, PR B, decisión del responsable sobre la imagen base, literal):** «Distroless nonroot (Recomendado)». La opción decía: «gcr.io/distroless/nodejs26-debian13:nonroot fijada por digest. Sin shell ni gestor de paquetes, usuario sin privilegios por defecto, menos vulnerabilidades para Trivy. Healthcheck con un script de Node; la versión exacta de Node se comprueba con un comando que ejecutas tú.»
  - Antes, un explorador de solo lectura mapeó `mcp-use build` y `mcp-use start`:
    - el paquete compilado deja fuera `mcp-use`, `zod` y `pg`, así que hacen falta las dependencias de producción;
    - `@mcp-use/inspector` y `@mcp-use/cli` vienen siempre, porque son dependencias de mcp-use; el Inspector solo se monta con `--with-inspector`;
    - `start` carga `.env` si existe (comprobado en `chunk-YIDA3FUN.js`);
    - en ejecución solo escribe en disco por la telemetría, que se apaga con `MCP_USE_ANONYMIZED_TELEMETRY=false`.
  - Digests leídos con `docker buildx imagetools inspect`: `node:26.13.1-trixie-slim` es `sha256:e6bedef…`, el mismo del contenedor de desarrollo; `nodejs26-debian13:nonroot` es `sha256:ffa8a75…`. Ejecutada, la distroless trae Node v26.13.1 (igual que `.nvmrc`) y el usuario 65532.
- **L12 (2026-11-23, B1: Dockerfile, `.dockerignore` y healthcheck):** RED → GREEN.
  - `Dockerfile` en tres etapas (build, deps y runtime). Valores sintéticos y no secretos solo para que `mcp-use build` compile. `npm ci` y `npm ci --omit=dev`. Usuario `65532:65532` explícito. `NODE_ENV=production` y telemetría apagada. `HEALTHCHECK` en forma exec. `CMD` con `mcp-use start`, sin `--with-inspector`. Incluye `src/` y `migrations/` para migrar con la misma imagen.
  - `.dockerignore`: `.env`, `.env.*`, pruebas, `node_modules`, `.git`, `.mcp-use`, `.devcontainer`, `.bundles` y documentación.
  - `src/healthcheck.ts`: sano si `GET /mcp` contesta con menos de 500.
  - Pruebas: `test/deploy/docker-image.test.ts` (estructura del Dockerfile y `.dockerignore`) y `test/deploy/healthcheck.test.ts` (200, 401 y 403 sanos; 500 y sin servidor, no).
  - **Comprobado con la imagen construida** (en Windows):
    - `docker inspect` da `User=65532:65532`, el `CMD` sin Inspector y el `ENV` de producción;
    - dentro no hay `.env`, `test`, `.git` ni herramientas de desarrollo;
    - con `--read-only --cap-drop ALL --security-opt no-new-privileges` y valores sintéticos, arranca y queda `healthy`.
  - **Fallo encontrado en la sonda y corregido:** el proceso podía escribir en `/app`, porque la imagen nonroot ya entra como 65532 y `WORKDIR` creaba la carpeta a su nombre. Ahora se crea como root (`USER 0:0`) y el usuario sin privilegios llega al final; una prueba fija el orden. Reconstruida, ya no escribe ni en `/app`, ni en `src`, ni en `node_modules`, ni en el build (`EACCES`).
  - Tamaño: 363 MB, casi todo `node_modules` (incluidos react y el Inspector, que mcp-use declara como dependencias).
- **L13 (2026-11-23, B2: cabeceras y CSP con la imagen real):**
  - **Sondeo de la imagen** (en Windows, puerto `127.0.0.1:3999`):
    - `/` da 404 en texto: el servidor no sirve páginas HTML;
    - `/mcp` sin token da 401;
    - los recursos del widget están en `/mcp/_mcp-use/views/lista-tareas/assets/…` (`application/javascript`, `nosniff`, sin caché);
    - los metadatos OAuth y el 401, que genera mcp-use antes de nuestro middleware, no llevan nuestras cabeceras (aviso A1 de la PR A de la Parte 6).
  - **Hallazgo para C2:** el HTML del widget carga su JS con `<script type="module">` desde el origen del servidor. Con un `Origin` ajeno (sintético, imitando al del host), el JS se sirve (200) pero sin `Access-Control-Allow-Origin`, y un módulo cargado desde otro origen necesita CORS. Se resuelve con «el dominio que Claude calcula para el widget» (S2.6, C2); la comprobación completa necesita un host real por HTTPS (PR D o Parte 9).
  - **RP-1 de la Parte 4:** `'unsafe-eval'` y `ws://` solo los añade mcp-use con la recarga en caliente de `mcp-use dev` (`hmrWs`, en `index-node.js`). Un control que intentaba demostrarlo dentro del proceso con `NODE_ENV=development` no funcionó (hace falta el servidor de desarrollo del CLI), así que se retiró en lugar de afirmar algo falso.
  - **RED → GREEN** (`test/http/deploy-headers.test.ts`):
    - nuestras respuestas llevan `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`;
    - las JSON llevan además `Content-Disposition: attachment; filename="api.json"`; el streaming y las respuestas que no son JSON, no;
    - en producción, la CSP del widget no lleva `'unsafe-eval'` ni `ws://`.
  - Con la imagen reconstruida, el JS del widget sigue saliendo (200) con la CSP nueva y sin `Content-Disposition`.
  - ASVS (`docs/seguridad/asvs-parte-06.md`): 14.4.2 parcial, 14.4.3 parcial (ampliado), 14.4.7 cumple.
  - Suite: 836 pruebas; lint y tipos sin errores.
- **L14 (2026-11-23, B3: Trivy en la CI):**
  - **Análisis previo en local** con Trivy 0.76.2 (imagen del 2026-11-05, 18 días; etiqueta = digest `sha256:8f6bb94…`):
    - dependencias de Node: 0;
    - sistema (Debian 13.8): 2 altas en `libssl3t64` 3.5.9 (CVE-2026-107494 y CVE-2026-124709, DoS en QUIC), «affected», sin versión corregida.
  - **Alcance real:** Node no enlaza la libssl de Debian (`ldd` en la imagen de compilación; el binario de distroless no menciona `libssl.so`), lleva su propio OpenSSL 3.5.9, y el servidor no usa QUIC.
  - **Decisión del responsable, literal:** «Excepciones con caducidad (Recomendado)». La opción decía: «Apruebas el job de CI. Las 2 CVE van a .trivyignore.yaml con su justificación y fecha de caducidad (30 días), como las excepciones de npm audit: cualquier otra alta o crítica falla, y al caducar la excepción vuelve a fallar si siguen sin parche.»
  - **RED → GREEN:**
    - job `image` en `.github/workflows/ci.yml`: construye la imagen, la guarda con `docker save` y la analiza con la imagen oficial de Trivy fijada por digest, sin action de terceros ni socket de Docker, con `--severity HIGH,CRITICAL --exit-code 1 --ignorefile` y sin `--ignore-unfixed`;
    - `.trivyignore.yaml` con las 2 CVE, justificación y caducidad 2026-12-23;
    - `test/deploy/trivy-ci.test.ts` fija todo lo anterior;
    - documentado en `docs/seguridad/excepciones-auditoria.md`.
  - **Pasos del job reproducidos en local:** con las excepciones, exit 0; sin ellas (control), exit 1 con «Total: 2 (HIGH: 2)».
- **L15 (2026-11-24, B4: verificador independiente de la PR B):** un primer intento quedó a medias porque se cortó la sesión; se relanzó desde cero. Revisó `main..31222c9` construyendo y ejecutando la imagen y con un análisis diferencial en el proceso de las cabeceras de 8 rutas, `main` frente a HEAD. **Sin bloqueos**, y los 7 puntos cumplidos.
  - **Lo que confirmó:**
    - los valores sintéticos de la compilación no quedan en la imagen (`docker history`);
    - la imagen no escribe en sus ficheros (`EACCES`, y `EROFS` con `--read-only`);
    - `/mcp/inspector` da 404;
    - el comando de migraciones funciona desde la imagen;
    - el JS y el CSS del widget se sirven igual con la CSP nueva;
    - el diferencial solo muestra las cabeceras pedidas;
    - Trivy aplica `expired_at` (con una fecha pasada vuelve a fallar);
    - el Node de distroless no carga la `libssl` de Debian (`/proc/self/maps`).
  - **Corregidos en una sola tanda** (RED → GREEN):
    - **ADV-B3b:** las excepciones de Trivy quedan limitadas a su paquete (`purls: pkg:deb/debian/libssl3t64`). Con la imagen guardada, Trivy pasa; en el control, con la `purl` de otro paquete, falla.
    - **ADV-B3c:** la prueba del job `image` ya no lee el job siguiente.
    - **`.dockerignore`:** también `**/.env` y `**/.env.*`.
    - **Healthcheck:** prueba contra un servidor que nunca contesta (sale con error en menos de 5 s).
    - **ADV-D1:** listas del resumen ASVS actualizadas (14.4.7 cumple, 14.4.2 parcial).
    - **ADV-B3a, documentado:** Trivy no ve el binario de Node de distroless ni su OpenSSL propio; se vigila a mano (`docs/seguridad/excepciones-auditoria.md`).
  - **Aceptado:** una línea `GET /mcp 401` en el registro cada 30 s por el healthcheck.
- **L16 (2026-11-24, B4: revisión de Gentle-AI y entrega de la PR B):**
  - Snyk Code: 0 hallazgos en `src/`. Uno nuevo de severidad baja (HTTP en el loopback en `test/deploy/healthcheck.test.ts`), aceptado como los anteriores de pruebas.
  - Evaluación de riesgo alto (14 ficheros, 618 líneas; scripts de shell en la CI). El responsable eligió «Revisar este cambio». Lineage `review-6751c226c85bbce1`, lentes risk, resilience y reliability, después de las correcciones de L15 → `approved` → `acknowledge-approved` → `acknowledged`.
  - Esta vez se guardaron enteros los avisos. Son 7, no bloqueantes y sin corrección abierta; se tratan como trabajo posterior:
    - `R3-ci-yaml-lf-only` (sugerencia): la prueba de la CI asume finales de línea LF.
    - `R3-healthcheck-port-fallback-untested` (sugerencia): falta probar que un `PORT` no válido usa 3000.
    - `R3-healthcheck-timing-margin` (advertencia): el margen de 5 s de la prueba del servidor mudo puede ser justo en una CI lenta.
    - `R3-trivy-db-network-flake` y `R4-trivy-db-download-no-cache` (advertencias): el job descarga la base de vulnerabilidades de Trivy en cada ejecución, sin caché; un fallo de red tumba la CI. Para la Parte 9 (mantenimiento de la CI).
    - `R3-widget-csp-no-control` (sugerencia): la prueba de la CSP del widget en producción no tiene control positivo (L13 lo explica).
    - `R4-healthcheck-liveness-only` (sugerencia): el healthcheck solo mira si el proceso contesta, no si llega a la base. Se valora en la PR C, con PostgreSQL.
  - Entrega: bundle `.bundles/parte-08-b.bundle` (`main..parte-08/imagen`). El push y la PR los hace el responsable.
- **L17 (2026-11-24, plan de la PR C aprobado, literal):** «Apruebo el plan (Recomendado)». La opción decía: «Empiezo por C2 (validación de producción) y el widget en línea, que son código con TDD; después el compose con Caddy y Keycloak, y al final las copias. Te enseñaré los diffs de configuración de seguridad antes de cada commit.»
  - Un explorador de solo lectura mapeó la PR C:
    - el CORS del widget: al activar `cors` con nuestra lista (`index.ts:58-60`), mcp-use quita el `Access-Control-Allow-Origin: *` de los recursos de las vistas; `mcp-use build --inline` mete el JS en el HTML;
    - el dominio de Claude: `{hash}.claudemcpcontent.com` con `_meta.ui.domain`, que según la documentación de Claude no está disponible para conectores locales;
    - Caddy 2.11.9-alpine, `sha256:003a978…`, creada el 2026-11-05, que corre como root por defecto;
    - la imagen de PostgreSQL trae `gpg` 2.4.7 y OpenSSL 3.5.7, pero no `age`;
    - Keycloak 26 en modo producción.
  - Decisiones del plan:
    - widget en línea; `ui.domain` y Claude web quedan para la PR D;
    - `https://localhost` con Keycloak en `/auth` (Windows no resuelve `*.localhost` sin editar `hosts`), y la consola de administración bloqueada en Caddy;
    - Caddy sin privilegios si puede abrir los puertos, y si no, root solo con `NET_BIND_SERVICE`;
    - Keycloak de producción propio;
    - base con 4 roles (ADR-002), `scram` y sin `trust`, y migraciones como servicio de un solo uso;
    - copias con `gpg` y clave pública (la privada, fuera), en una carpeta de Windows fuera del repositorio, guardando las 7 últimas;
    - red interna con solo Caddy publicado;
    - validación de producción al arrancar;
    - `.env.produccion` generado por script y nunca leído por el agente.
- **L18 (2026-11-24, C2, primera parte: reglas de producción):** RED → GREEN.
  - `src/config/production-config.ts` (`assertProductionReady`). Con `NODE_ENV=production`: `PERSISTENCE=postgres`; `OAUTH_ISSUER` y `MCP_RESOURCE_URL` en `https`; `ALLOWED_ORIGINS` fijada a mano y toda en `https`. El error nombra la variable sin repetir el valor; fuera de producción no exige nada. `index.ts` la aplica después de validar el formato de cada variable.
  - Pruebas: unitarias (`test/config/production-config.test.ts`) y de composición (en producción y con memoria, `index.ts` no arranca).
  - **Dos pruebas anteriores dejaron de arrancar**, porque usaban `NODE_ENV=production` con configuración de desarrollo:
    - `inspector-production` pasa a una configuración de producción sintética (PostgreSQL y `https` con dominios `.invalid`; no toca la base ni verifica tokens);
    - la de la CSP del widget deja de fijar `NODE_ENV`, que dentro del proceso no decide esa CSP (L13), y su título dice lo que de verdad comprueba.
  - `docs/configuracion.md`: sección «Reglas de producción».
  - Suite: 857 pruebas; lint y tipos sin errores.
- **L19 (2026-11-24, C2, segunda parte: widget en línea):** RED → GREEN.
  - `package.json` (`build`) y el `Dockerfile` usan `mcp-use build --inline`; una prueba de `test/deploy/docker-image.test.ts` lo fija.
  - **Problema encontrado al construir la imagen:** `mcp-use build` fija `NODE_ENV ??= "production"` (`@mcp-use/cli`) e importa `index.ts`, así que las reglas de L18 rechazaban los valores sintéticos en memoria de la compilación.
  - **Solución:** las reglas no se aplican con `MCP_USE_PHASE=build`, la fase en la que mcp-use solo lee las herramientas y las vistas, sin servir peticiones. Se descartaron dos alternativas: `NODE_ENV=development` en la compilación, que podría compilar el widget en modo desarrollo, y una configuración de producción completa en el Dockerfile, que exigiría contraseñas falsas.
  - Pruebas: en la fase de compilación no se exige nada; en cualquier otra fase, sí.
  - **Con la imagen reconstruida:**
    - el manifiesto declara la vista `inline`, con el JS (502 KB) y el CSS dentro;
    - en producción y con memoria, el contenedor no arranca («El servidor no está configurado: PERSISTENCE.»).
  - `docs/configuracion.md` actualizado.
- **L20 (2026-11-24, C1: compose de producción local):** RED → GREEN, y comprobado con el stack levantado.
  - **Ficheros:**
    - `deploy/docker-compose.yml`: caddy, app, migrate, db y keycloak, con redes `borde` e `interna` (`internal: true`);
    - `deploy/Caddyfile`;
    - `deploy/keycloak/Dockerfile`: imagen optimizada (`kc.sh build` con PostgreSQL, salud y `/auth`), para arrancar con `start --optimized` y el sistema de ficheros de solo lectura;
    - `deploy/keycloak/realm-mcp-app.json`: realm `mcp-app`, derivado del de desarrollo. El cliente `mcp-app-cliente` solo admite `http://127.0.0.1:3335/oauth/callback`, la audiencia es `https://localhost/mcp` y pepe y luis son sintéticos, con contraseñas por variable;
    - `deploy/postgres/init/01-roles.sh`: cuatro roles, con el de migraciones dueño de `app`, la aplicación con SELECT, INSERT y UPDATE, identidad dueña de `identity` y `scram-sha-256`;
    - `scripts/deploy/generar-env-produccion.sh`: secretos aleatorios **fuera del repositorio**, con permisos 600. Se niega a escribir dentro del repositorio y a sobrescribir.
  - **Endurecimiento de cada servicio:**
    - todos con `read_only`, `cap_drop: ALL` y `no-new-privileges`, sin `cap_add`;
    - Caddy es root sin ninguna capacidad: abre 80 y 443 gracias al sysctl `net.ipv4.ip_unprivileged_port_start=0` de su espacio de red;
    - PostgreSQL corre como 999 desde el principio, con tmpfs en `/var/run/postgresql`;
    - Keycloak corre como 1000, con tmpfs en `data/tmp`.
  - **Pruebas:** `test/deploy/produccion-local.test.ts` cubre el compose, el Caddyfile, el realm, los roles y el generador (que se ejecuta de verdad).
  - **Stack levantado en Windows** (secretos generados por el responsable, nunca leídos):
    - la base, las migraciones (5 de `app` y 1 de `identity`), Keycloak y la aplicación quedan sanos;
    - `docker inspect`: los cinco con `ReadonlyRootfs=true`, `CapDrop=[ALL]` y `CapAdd=[]`;
    - solo Caddy publica puertos, 80 y 443 en `127.0.0.1` (el 3000 y el 5432 abiertos son del entorno de desarrollo);
    - con el certificado raíz de Caddy: `http://` da 308 a `https://`; `/mcp` da 401; los metadatos del recurso nombran `https://localhost/mcp` y el emisor es `https://localhost/auth/realms/mcp-app`; sin el certificado, el TLS falla.
  - **Fallo de seguridad encontrado al probar y corregido:** la consola de administración de Keycloak respondía **200 desde fuera**, y el realm master llegaba a Keycloak. Caddy ordena las directivas a su manera (`handle` antes que `respond`), así que el bloqueo no se aplicaba. Ahora va dentro de `route`, que respeta el orden; una prueba lo fija. Reprobado: `/auth/admin/…` y `/auth/realms/master/…` dan 403, y el realm `mcp-app` sigue con 200.
  - `migrate` lleva `pull_policy: never`: antes, compose intentaba descargar `mcp-app:produccion` de un registro.
  - `docs/configuracion.md`: sección «Producción local».
- **L21 (2026-11-24, C3, primera parte: copias cifradas):**
  - **Ficheros:** `deploy/copias/generar-claves.sh`, `copia.sh` y `restaurar.sh`, y los servicios `claves`, `copia` y `restaurar` del compose. Llevan el perfil `operaciones`, sin privilegios ni puertos; `claves` corre sin red.
  - **Pruebas** (`test/deploy/produccion-local.test.ts`, describe C3):
    - la copia solo monta la clave pública, y la privada solo se monta para restaurar;
    - cifra con la clave pública, sin contraseña guardada, y deja un SHA-256;
    - copia las dos bases y conserva 7 de cada una, sin dejar copias a medias;
    - la restauración va a una base aparte y compara identidades, alias y tareas;
    - la clave privada lleva frase de paso y no se sobrescribe.
  - Esta vez los scripts se escribieron antes que las pruebas, así que se hizo un control negativo: si la copia monta la clave privada, la prueba falla.
  - **Claves:** el responsable las generó con su frase de paso. La clave pública es `ed25519/EAF2B25739A1B03D` con la subclave de cifrado `cv25519/B6F11C00F9044846`.
  - **Comprobado en el stack:**
    - la copia crea `mcp_app-…` y `keycloak-…` cifrados, con su `.sha256`, en `C:\mcp-app-copias`;
    - sin la clave privada: no contienen la firma `PGDMP` de un volcado en claro; `gpg --list-packets` da `pubkey enc` para la subclave `B6F11C00F9044846` con `mdc_method: 2`; y descifrar es imposible;
    - rotación con `COPIAS_CONSERVAR=1`: borra las antiguas y deja una de cada base.
  - **Pendiente:** la prueba de restauración, después de la prueba manual con pepe y luis, para tener identidades y tareas reales que comparar.
- **L22 (2026-11-24, C3 restauración y prueba manual de C4):** el responsable siguió `docs/ux/prueba-manual-parte-08.md`.
  - **Certificado:** el responsable comprobó el sujeto y la huella, y lo importó en el almacén de su usuario.
  - **pepe:** entra por `https://localhost` con la contraseña de producción. Empieza con 0 tareas y crea 3.
  - **luis:** después del cierre de sesión, ve 0 tareas, sin ninguna de pepe, y crea la suya desde el formulario del widget.
  - **Widget:** el widget visual «Mis tareas» aparece en Claude Desktop y permite crear tareas. Confirma C2 (`--inline`).
  - **Consola de administración:** `https://localhost/auth/admin/` responde 403 en el navegador.
  - **Copia y restauración (ALIAS-007):**
    - la copia `20261124T201354Z` de `mcp_app` y de `keycloak` pasa la comprobación SHA-256;
    - se descifra con la clave privada y la frase de paso del responsable, y se restaura en `mcp_app_restaurada`;
    - identidades, alias y tareas, incluidas las borradas, salen «iguales», con 0 reasignaciones;
    - un argumento inválido (`FECHA` literal) se rechaza con «Fecha no válida.».
  - **Huecos de la guía, para corregir en C4:**
    - no explica cómo desactivar la entrada `tareas-local`: el JSON no admite comentarios, así que hay que retirar el bloque;
    - no pone un ejemplo del formato de la fecha.
- **L23 (2026-11-24, C4: cierre de la producción local):**
  - **Hallazgo: `trust` en el socket local.** El sondeo de la base en uso mostró `local all all trust`: el compose solo pedía `--auth-host=scram-sha-256`, y la imagen de postgres deja `trust` en el socket local si no se indica otra cosa. El socket solo se alcanza desde dentro del contenedor `db`, pero el pendiente S8 dice que `trust` no debe existir fuera de desarrollo.
  - **Decisión del responsable:** «Scram y recrear base (Recomendado)».
  - **Cambio:** `POSTGRES_INITDB_ARGS` lleva también `--auth-local=scram-sha-256`.
    - RED: la prueba nueva de `test/deploy/produccion-local.test.ts` falla por la falta de `--auth-local`. GREEN con el cambio.
    - La prueba ignora los comentarios del compose, que mencionan la palabra.
  - **Volumen `pgdata` recreado:** el stack arranca sano y `migrate` termina con 0, con 5 migraciones de `app` y 1 de `identity`.
    - `pg_hba_file_rules`: todas las reglas son `scram-sha-256`.
    - `psql` por el socket sin contraseña falla con «no password supplied».
    - La copia funciona contra la base nueva (`20261124T202139Z`).
    - Se perdieron las tareas sintéticas de la prueba manual. Las copias anteriores siguen en `C:\mcp-app-copias`, pero ya no coinciden con la base en uso.
  - **ALIAS-004 en la base de producción local, con roles por `SET ROLE` y sin ver secretos** (sondeo antes y después de recrear la base):
    - el rol de la aplicación no lee ni inserta en `identity.identities` (`permission denied for schema identity`);
    - no borra `app.audit_events` ni escribe `app.schema_migrations`;
    - el rol de identidad no lee `app.tasks`.
  - **Documentación:**
    - `docs/configuracion.md`: sección «Separación de entornos» (S6).
    - `docs/privacidad/matriz-proveedores.md`:
      - producción local en el propio equipo y proveedor remoto pendiente de la PR D;
      - filas de registros de imágenes y npm, y de la autoridad pública (PR D);
      - inventario de almacenamiento y cachés.
    - `docs/privacidad/telemetria.md`: la producción local.
    - `docs/seguridad/matriz-requisitos-v4.md`: ALIAS-004 cumplido, ALIAS-007 cumplido en la producción local, PRIV-002 parcial (falta el borrado físico a los 30 días y la caché del host, Parte 9).
    - Guía de la prueba manual: cómo retirar la entrada `tareas-local` y el formato de la fecha.
- **L24 (2026-11-24, C4: verificador independiente y correcciones):**
  - **Verificador:** sin bloqueantes.
    - 899 pruebas, lint y tipos en verde.
    - En vivo: 17 variantes de ruta para llegar a la consola de administración o al realm master dan 403; usuarios, sistema de ficheros de solo lectura y capacidades de los 5 servicios correctos; ninguna regla `trust`; privilegios de los roles correctos.
  - **Decisión del responsable:** «A1, A2, A3 y A4 (Recomendado)». A5 (probar la restauración de la copia de Keycloak) y A7 (post-logout con comodín, sin HSTS) quedan para la PR D.
  - **A1, reproducido por el verificador.** El generador de secretos comparaba las rutas distinguiendo mayúsculas, y NTFS no las distingue: con `C:\DEV_SPEC\…` escribía dentro del repositorio.
    - Arreglo: compara en minúsculas.
    - Probado en Windows con `/C/DEV_SPEC/MCP_APP/tmp-a1/.env.produccion`: se niega y no crea nada.
    - En NTFS, `chmod 600` no tiene efecto, así que lo que decían L20 y el script sobre los permisos 600 solo vale en Linux. Corregido en el script y en `docs/configuracion.md`.
  - **A2.** El generador creaba la carpeta destino antes de negarse.
    - Arreglo: todas las comprobaciones van antes de crear nada (`realpath -m`).
    - También se niega con un enlace simbólico roto.
    - La prueba de «se niega» comprueba ahora el mensaje y que el contenido no cambia.
  - **A3.** `MCP_URL`, la URL pública del servidor (S2.6), no se validaba.
    - Arreglo: en producción tiene que estar fijada y ser `https`.
    - Documentado en «Reglas de producción».
  - **A4.** `01-roles.sh` pasaba las contraseñas de los roles por la línea de comandos de `psql`, donde se ven con `ps`.
    - Arreglo: `psql` las lee del entorno con `\getenv`.
    - Probado en una base desechable con la misma imagen y contraseñas sintéticas: el script se ejecuta, cada rol entra con su contraseña y una incorrecta se rechaza. Confirma además que `--auth-local=scram-sha-256` no rompe la inicialización.
  - Cada arreglo tuvo su RED antes del GREEN.
  - **Aviso del verificador que se deja como está (A4):** la base conserva en su entorno las contraseñas de los roles, aunque solo las usa al inicializar.
- **L25 (2026-11-24, cierre de la PR C):**
  - **Revisión de gentle-ai** sobre el rango confirmado `main..parte-08/produccion-local`, de riesgo alto y con escalado del punto 2.
    - El responsable eligió «Revisar este cambio».
    - Las cuatro lentes trabajaron en paralelo: riesgo, resiliencia, legibilidad y fiabilidad.
    - Resultado `approved`, aprobación registrada con `acknowledge-approved` (linaje `review-2e4fa2304e7e9724`, autoridad consumida). Ningún bloqueante.
  - **11 avisos informativos**, como seguimiento para la PR D o la Parte 9:
    - R1-001: `production-config.ts:21`.
    - R2:
      - `COPIAS_CONSERVAR` no se valida (`copia.sh:18`);
      - el comentario de `index.ts:43-44` no nombra `MCP_URL`;
      - una etiqueta de desarrollo en el cliente del realm (`realm-mcp-app.json:92-93`).
    - R3:
      - las pruebas de los scripts de copia solo leen el texto;
      - `generar-claves.sh` puede dejar un estado parcial;
      - no se verifica la copia de Keycloak;
      - la restauración compara con la base en uso, no con la copia misma.
    - R4:
      - la copia de Keycloak no se verifica;
      - pueden quedar ficheros parciales huérfanos (`copia.sh:35-40`);
      - la comprobación de la restauración depende de la base en uso.
  - Snyk: 0 problemas de severidad media o alta; los 5 de severidad baja son de pruebas anteriores a la PR C.
  - **Entrega:** bundle `.bundles/parte-08-c.bundle`, PR contra `main`.
