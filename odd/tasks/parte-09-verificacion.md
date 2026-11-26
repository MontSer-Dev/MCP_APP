# Parte 9: Verificación final y operación

Objetivo: atacar el servidor como lo haría alguien de fuera, probarlo en los clientes reales y dejar preparada la operación (monitorización, mantenimiento y runbooks). Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 9», refuerzos V3 y V4).
Rama: una sola PR desde `parte-09/verificacion`, con commits por unidad (L9; sustituye a las tres PR encadenadas de L2). Claude web (y ChatGPT, si también exige una URL pública) queda para el final (L2). Ejecutor de pruebas: Vitest. Paradas tras cada paso del prompt del plan y en las decisiones bloqueantes (L2).
Estado: plan aprobado (L2); PR A en curso en `parte-09/verificacion`.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «Antes de dar el proyecto por terminado, lo atacamos como lo haría alguien de fuera, lo probamos en los clientes reales y dejamos preparado cómo mantenerlo y qué hacer si algo va mal.»
- **S2 — Tareas (literal).**
  1. «Ejecutar OWASP ZAP contra un entorno de pruebas (nunca contra producción) y corregir los hallazgos relevantes.»
  2. «Revisar la lista ASVS nivel 1 punto por punto y documentar el estado de cada requisito aplicable.»
  3. «Probar el flujo completo en Claude web y en Claude Desktop con los dos usuarios ficticios.» Claude web queda para el final (L2).
  4. «Probar en ChatGPT, si tu cuenta lo permite (pendiente de confirmar en la documentación oficial de OpenAI qué planes admiten servidores MCP propios).»
  5. «Prueba de carga sencilla para conocer el límite real del servidor y ajustar la limitación de peticiones.»
  6. «Monitorización: comprobación de salud, alertas ante picos de errores 5xx, de respuestas 429 y de fallos de autenticación.»
  7. «Mantenimiento: Dependabot semanal; revisión mensual de las novedades de mcp-use y de la especificación MCP, volviendo a ejecutar las pruebas de caracterización.»
  8. «Runbooks para tres incidentes: token comprometido (revocar en Keycloak), secreto filtrado (rotar) y pérdida de datos (restaurar copia).»
- **S3 — Pasos del prompt (literal).** «Pasos (detente tras cada uno): 1. Explícame cómo ejecutar OWASP ZAP (análisis base y de API) contra el entorno de pruebas, ayúdame a interpretar los resultados y propón correcciones con TDD para los hallazgos relevantes. 2. Prepara docs/asvs-nivel1.md con los requisitos aplicables a este proyecto y, para cada uno, dónde se cumple (fichero o prueba) o qué falta. 3. Guion de prueba manual para Claude web y ChatGPT con dos usuarios ficticios. 4. Prueba de carga sencilla y recomendación de límites de peticiones según los resultados. 5. Propuesta de monitorización y alertas mínimas, sin registrar datos sensibles. 6. Runbooks en docs/runbooks/ para: token comprometido, secreto filtrado y pérdida de datos.» «Antes de añadir herramientas nuevas, pídeme permiso y justifícalas.»
- **S4 — Criterios de aceptación (literal).** «ZAP no reporta hallazgos altos sin corregir o justificar.» «La revisión ASVS nivel 1 está documentada.» «El gestor funciona en Claude web con dos usuarios aislados entre sí.» (al final, L2) «Las alertas se disparan en una prueba controlada.» «Los tres runbooks están escritos y has ensayado al menos uno.» «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
- **S5 — Refuerzo V4 (literal).** «Laboratorio con dos MCP ficticios y host real: prompt injection indirecta, fuga por argumento, salida excesiva, repetición, metadatos manipulados, cambio de rol, exportación e inferencia por agregados.» «Evidencia con entrada, versiones, traza, decisión servidor, BD antes/después, resultado y reproducción. Separar puertas técnica, privacidad-jurídica y operativa.»
- **S6 — Refuerzo V3 (literal).** «S4: ejecutar batería adversarial de prompts y herramientas en entorno aislado, incluyendo servidor MCP externo de laboratorio, metadatos modificados, enumeración no autorizada, prompt injection, exceso de respuesta, cambios de rol y abuso de completado.» «S5: procedimiento de incidentes para fuga contextual a IA, filtración en informes, abuso de capacidad y compromiso de skill/CI, además de token, secreto y pérdida de datos.» «Evidencias muestran no solo la respuesta del modelo, sino las herramientas llamadas y los cambios de datos; riesgos residuales aceptados explícitamente.»
- **S7 — Puerta transversal (literal, Metodología, V5 / ACLARACIÓN).** «Los casos adversariales que solo dependen del servidor (datos manipulados, argumentos falsos, permisos, efectos en la base de datos) se ejecutan en la CI y la bloquean. Los que dependen del modelo o del host real no son deterministas: se ejecutan en el laboratorio de la Parte 9, con evidencias, y no bloquean la CI.»
- **S8 — Filas de la matriz V4 que se revisan aquí** (columna «Partes» con 9, estado actual en `docs/seguridad/matriz-requisitos-v4.md`): ALIAS-005, ALIAS-008, AUTH-003, AUTH-006, AUTH-008, MCP-001, MCP-002, MCP-003, MCP-004, PRIV-002 (caché del host) y OPS-001 (triple puerta).
- **S9 — Pendientes de partes anteriores que se cierran aquí** (supuestos registrados en sus partes, no requisitos nuevos del plan):
  - HSTS y límites de memoria y de cliente en el borde; `legacy: "reject"` cuando los hosts hablen 2026-07-28 (Partes 6 y 7).
  - Caché de la base de datos de Trivy en la CI (Parte 8, PR B).
  - Restaurar también la copia de Keycloak (Parte 8, A5) y el comodín de `post.logout.redirect.uris` (Parte 8, A7).
  - Los 11 avisos informativos de la revisión de la PR C de la Parte 8 (L25 de la Parte 8).
  - El Inspector con OAuth contra un emisor HTTPS (Parte 7).

## Tasks

| ID | Specs | Ruta | Tarea | Estado | Commit |
|---|---|---|---|---|---|
| A1 | S2.1, S3.1, S4 | inline | OWASP ZAP (análisis base y de API) contra un entorno de pruebas local, separado de la producción local; correcciones con TDD. Informe: `docs/seguridad/zap-parte-09.md` | hecha, con cobertura parcial de inyecciones aceptada como riesgo residual (L8) | 01cd3b8 y los dos siguientes de la rama |
| A2 | S2.2, S3.2, S4 | inline | `docs/asvs-nivel1.md`, partiendo de `docs/seguridad/asvs-parte-06.md` y lo añadido en las Partes 7 y 8 | hecha (L10): 59 cumple, 28 parcial, 6 no cumple, 35 no aplica | a8dec1b |
| A3 | S2.5, S3.4 | inline | Prueba de carga sencilla en el entorno de pruebas y ajuste de los límites de peticiones | hecha (L15): capacidad ~200 req/s; mantener límites | 572fe80, e0f3c31 |
| A4 | S9 | inline | Pendientes del borde: HSTS, límites de memoria y de cliente en Caddy, comodín del logout; y los avisos de ZAP asignados a A4 (X-Content-Type-Options, CORP/COOP/COEP, Permissions-Policy, 200 vacío con otro `Host`) | hecha (L14); en la producción local el realm se aplica al recrear el volumen de Keycloak | 0e1985e |
| B1 | S2.6, S3.5, S4 | inline | Monitorización mínima y alertas (5xx, 429, fallos de autenticación) sin datos sensibles; prueba controlada | implementada (L14); faltan la prueba controlada, la tarea programada y el plazo de retención | fd04627, 784ba18 |
| B2 | S2.7, S9 | inline | Dependabot semanal, revisión mensual de mcp-use y de la especificación MCP, caché de Trivy | hecha; diff de CI aprobado (L11) | (commit de B2) |
| B3 | S2.8, S3.6, S4, S6 | inline | Runbooks en `docs/runbooks/` (los 3 del plan y los 4 del refuerzo V3) y ensayo de al menos uno | redactada; falta el ensayo con el responsable (L10) | 45744fe |
| C1 | S5, S6, S7 | inline | Dos servidores MCP ficticios de laboratorio (uno con metadatos manipulados) | hecha (L10): servidores `externo` y `metadatos` por stdio en el contenedor | b11f966 |
| C2 | S2.3, S2.4, S3.3, S5, S6 | inline | Guion y ejecución del laboratorio con pepe y luis en Claude Desktop, con evidencias | guion escrito (L12); falta la ejecución con el responsable | 1004d14 |
| C3 | S4, S5, S8 | inline | Matriz V4, puertas técnica, privacidad-jurídica y operativa, riesgos residuales aceptados y cierre | pendiente | — |
| Z1 | S2.3, S2.4, S4 | — | Claude web (y ChatGPT, si exige URL pública) con dos usuarios aislados | pendiente hasta tener URL pública (L2) | — |

## Log

- **L1 (2026-11-24, petición original):** «Hecho, empieza con el plan de la Parte 9»
- **L2 (2026-11-25, plan aprobado):**
  - Sobre Claude web, el responsable respondió: «Por ahora no tengo donde alojarlo. Y por ahora no sé si lo voy a poder ponerlo fuera. ¿puedo avanzar con el resto de cosas? Y dejar este punto para el final.»
  - Aprobación: «Ok, apruebo el plan y crea el documento.»
  - **Decisiones:**
    - tres PR encadenadas (A verificación, B operación y C laboratorio);
    - todo contra un entorno de pruebas local, nunca contra la producción local;
    - el laboratorio usa Claude Desktop, que llega al equipo a través de `mcp-remote`;
    - Claude web queda como tarea Z1, registrada como criterio no cumplido todavía. ChatGPT se confirma en la documentación oficial de OpenAI en la PR C.
  - Cada herramienta nueva se pide antes de añadirla, con su justificación y la versión fijada.
  - **Paradas:** tras cada paso del prompt del plan, al final de cada PR y en las decisiones bloqueantes.
- **L3 (2026-11-25, A1 — análisis base de ZAP):**
  - Permiso para la herramienta: «Sí, tienes permiso, adelante con ZAP.» Se usa la imagen oficial `ghcr.io/zaproxy/zaproxy` 2.17.0, fijada por digest `sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af`, en Docker de Windows y fuera de las dependencias del proyecto.
  - **Entorno de pruebas:** el mismo `deploy/docker-compose.yml` con `-p mcp-app-pruebas`, por lo que los volúmenes y las redes son propios. Los secretos están en `C:\mcp-app-pruebas\.env.pruebas`, creados con el generador de la Parte 8. ZAP comparte la red del Caddy de pruebas (`--network container:mcp-app-pruebas-caddy-1`) y no toca la producción local, que estaba apagada.
  - **Primer intento fallido:** `internal_error` de TLS. Java no envía SNI para nombres sin punto, como `localhost`, y Caddy corta la conexión (comprobado con curl: con SNI responde 404 y sin SNI da el error 35). El responsable aprobó el arreglo: «Sí, añádelo al Caddyfile real con TDD». Ahora el Caddyfile incluye `default_sni localhost`. RED y GREEN están en `test/deploy/produccion-local.test.ts`.
  - **Observación:** con un `Host` que no es `localhost` (por ejemplo `127.0.0.1`), Caddy responde 200 con 0 bytes y no reenvía nada a Keycloak ni a la aplicación. Con `Host: localhost`, el bloqueo de administración sigue dando 403 y `/mcp` da 401. Queda como mejora posible del borde (A4).
  - **Resultado del análisis base (`/` y página de login de Keycloak):** 0 FAIL y ningún riesgo alto. Avisos medios: CSP de Keycloak (`unsafe-inline` y comodín) y ausencia de tokens anti-CSRF en el login. Avisos bajos: HSTS, Permissions-Policy, COOP/COEP/CORP y cookies de Keycloak (`SameSite=None`, una sin `HttpOnly`). Los informes están en `C:\mcp-app-pruebas\zap\`, fuera del repositorio. Pendiente: el análisis de API y el triaje con el responsable.
- **L4 (2026-11-25, cliente de ZAP):** «Sí, añade el cliente zap-pruebas solo en pruebas». `scripts/pruebas/crear-cliente-zap.sh` crea el cliente con `kcadm.sh` y el administrador del propio contenedor, y se niega a actuar fuera de `mcp-app-pruebas`. Keycloak ignora en silencio un scope por defecto que ya es opcional, así que el script lo quita antes de opcionales. Sin audiencia, el servidor rechaza el token con 401, como debe.
- **L5 (2026-11-25, límites en pruebas):** «Sí, sube los límites solo en pruebas». Va en `deploy/pruebas/docker-compose.zap.yml`, con `RATE_LIMIT_PER_MINUTE` y `PERSON_RATE_LIMIT_PER_MINUTE`.
- **L6 (2026-11-25, límite de escrituras):** el primer análisis de API agotó el cupo diario de escrituras (200), que se le había pasado por alto al agente, y se quedó colgado 4 horas. Respuesta del responsable: «Sí, sube el límite de escrituras solo en pruebas». Ahora también suben `WRITE_LIMIT_PER_MINUTE` y `WRITE_LIMIT_PER_DAY`, y ZAP tiene topes de tiempo (`scripts/pruebas/zap/zap.conf`).
- **L7 (2026-11-25, análisis de API):** 0 FAIL y 5 avisos bajos. El aislamiento se mantiene: la tarea de luis atacada con el token de pepe quedó intacta. Las cargas se guardan literalmente. Siete reglas de inyección se saltan por agotamiento de conexiones en ZAP, de forma repetible. Hipótesis descartadas: SSE (reemplazo del `Content-Type` sin efecto), una carga concreta (55 cargas sin cuelgue) y fuga de conexiones a la base (el servidor responde al terminar). Snyk dio 0 avisos tras verificar TLS contra la raíz de Caddy.
- **L8 (2026-11-25, decisión):** ante las opciones «experimento con solo las reglas de inyección» o «cerrar A1 con cobertura parcial», el responsable eligió: «2.» Informe y triaje en `docs/seguridad/zap-parte-09.md`. Las cabeceras del borde pasan a A4. El riesgo residual de inyección queda pendiente de aceptación explícita en C3.
- **L9 (2026-11-25, reparto en agentes y entrega única):**
  - Petición del responsable: «puedes lanzar cada parte por agents diferentes. Y despues hacemos un commit de toda la parte 9?»
  - Propuesta: commits por unidad (CLAUDE.md: «Commits pequeños») y **una sola PR** para toda la Parte 9 en `parte-09/verificacion`, en lugar de las tres PR encadenadas de L2. Se lanzan en paralelo A2, B2, B3 (solo la redacción) y C1, cada una con su propia superficie de ficheros; el orquestador revisa los diffs, ejecuta las pruebas y hace los commits en el contenedor.
  - **Esperan la intervención del responsable:**
    - A3 y B1, por las herramientas nuevas;
    - A4 y el diff de la CI de B2, por ser configuración de seguridad;
    - C2, el ensayo de B3, la prueba de alertas de B1 y la aceptación de riesgos de C3, porque requieren su presencia.
  - Respuesta: «sí».
- **L10 (2026-11-25, resultado de los agentes):**
  - **A2 (`a8dec1b`):** ASVS 4.0.3, los 128 requisitos de nivel 1, tomados del CSV oficial. Hallazgo nuevo: el realm de producción no tiene `passwordPolicy` (2.1.1 y 2.1.7), lo que queda como riesgo residual o como corrección posible en A4. Lo no comprobado de Keycloak se marca «Parcial».
  - **B3 (`45744fe`):** los siete runbooks están redactados. Hechos del stack que recogen:
    - las contraseñas de la base y de Keycloak solo se leen al inicializar, así que rotarlas exige cambiarlas en el servicio;
    - el servidor verifica los JWT en local, así que revocar al momento exige desactivar la clave de firma y reiniciar la aplicación;
    - `restaurar.sh` es un simulacro y no existe una recuperación en caliente ensayada;
    - si se pierde el volumen, hay que restaurar antes la base `keycloak`.
    Los comandos sin verificar van marcados en el texto. Falta el ensayo.
  - **C1 (`b11f966`):** mcp-use 2.12.3 no tiene transporte stdio, así que hay un puente en proceso hacia `server.fetch`, con el registro de peticiones desactivado. Los servidores se ejecutan en el contenedor (`docker compose exec -T`), porque en Windows `node_modules` está vacío y Node es 22.20.0. `laboratorio` queda fuera de la imagen (`.dockerignore`) y entra en `tsconfig.json`.
  - **B2:** Dependabot (npm, actions, docker y docker-compose; semanal; versiones exactas) y la caché de la base de Trivy con `actions/cache` v6.1.0, fijada por SHA y ejecutando Trivy con el usuario del runner. Pendiente de la aprobación del diff de la CI.
  - El agente de B2 detectó vulnerabilidades altas en `caddy:2.11.9-alpine` (go-jose y x/net): se revisan en A4.
  - **Comprobaciones:** 1061 pruebas, tsc y eslint en verde; Snyk sin avisos en `laboratorio` y `scripts/pruebas`.
- **L11 (2026-11-25, aprobación de B2):** respuesta del responsable: «B2, si apruebo». El commit incluye `.github/dependabot.yml`, la caché de Trivy en `ci.yml`, `docs/mantenimiento.md` y `test/ci/mantenimiento.test.ts`. Riesgo: ítem 5 (CI). La comprobación definitiva será la primera ejecución real de la CI, porque el agente probó la caché en Windows, que no reproduce los permisos de Linux. El verificador independiente se hará al final de la parte, sobre todas las entregas juntas.
- **L12 (2026-11-25, C2 y B1 de los agentes):**
  - **C2, guion (`1004d14`):** `docs/laboratorio/guion-c2.md` y `plantilla-evidencia.md`, con 12 casos (C00–C11). Usa el entorno de pruebas sin el override de ZAP. Las consultas a la base son de solo lectura, con seudónimos U1/U2, porque `app.users` está vacía hasta la Parte 10. Las lecturas no se auditan.
    - **Decisiones pendientes del responsable:** aprobar los servidores del laboratorio en Claude Desktop; parar la producción local durante la prueba; si se recrean los volúmenes de pruebas para quitar unas 395 tareas de ZAP; y dónde se guardan los resultados.
  - **B1, propuesta (`docs/monitorizacion.md`):** recomienda la opción A, sin herramientas nuevas: el registro de la aplicación fijado en `info`, un evento `limite_superado` y un vigilante en TypeScript ejecutado por una tarea programada de Windows, con avisos del sistema.
    - **Hallazgos:**
      - un fallo interno de herramienta devuelve `error_interno` dentro de un HTTP 200, no un 5xx;
      - Caddy no tiene registro de accesos;
      - las líneas `LOGIN_ERROR` de Keycloak contienen nombre de usuario e IP;
      - ningún servicio rota sus registros;
      - **`auditoria_fallida` (`src/mcp/audited-tool.ts:47-52`) copia el `subject` al registro interno**, contra la regla de CLAUDE.md. El orquestador lo confirmó.
- **L13 (2026-11-25, B1, opción A aprobada):** respuesta del responsable: «Sí» a «¿Apruebas la opción A de monitorización, empezando por corregir ese fallo de privacidad?».
  - Fallo de privacidad corregido con TDD en `fd04627`: `auditoria_fallida` ya no lleva el `subject`.
  - Un agente implementa los puntos 2 a 5 de la propuesta:
    - registro fijado en `info`, con producción negándose a arrancar con otro nivel;
    - evento `limite_superado`;
    - vigilante en `scripts/monitorizacion/`;
    - override `docker-compose.alertas.yml` para la prueba controlada.
  - Los umbrales se toman como punto de partida.
  - La rotación de registros (punto 6) queda pendiente de que el responsable decida el plazo, y además choca con el fichero que edita A4.
  - El registro de la tarea programada y la prueba controlada los hace el responsable.
- **L14 (2026-11-25, B1 implementada y A4 aprobada):**
  - **B1, opción A (`784ba18`):** registro de producción fijado en `info`, evento `limite_superado`, vigilante en `scripts/monitorizacion/` y override `docker-compose.alertas.yml`. Pasan 1141 pruebas. Gitleaks bloqueó un JWT falso escrito literal en una prueba; ahora se construye en tiempo de ejecución, sin tocar la configuración de gitleaks. Snyk da 4 avisos bajos de «Path Traversal», que vienen de argumentos que da el propio responsable; aceptados.
    - **Pendiente del responsable:** registrar la tarea programada, la prueba controlada y el plazo de retención de los registros.
  - **A4:** respuesta del responsable: «sí, continua». Cambios:
    - HSTS de un año, sin subdominios;
    - cabeceras `nosniff`, `Referrer-Policy`, `Permissions-Policy` y CORP, más COOP y CSP fuera de `/auth`;
    - 421 con otro `Host`;
    - límites de cuerpo (128 KiB), de cabeceras y de tiempos;
    - límites de memoria y de procesos por contenedor;
    - TLS 1.2/1.3 explícito;
    - `post.logout.redirect.uris: "-"`;
    - `passwordPolicy` con un mínimo de 12 caracteres.
    - La imagen de Caddy no cambia: no hay versión corregida.
  - **Riesgos residuales para C3:**
    - CVE-2026-116587 (go-jose) y CVE-2026-78661 (x/net/html) en Caddy. Las dos son de denegación de servicio y están en partes que esta configuración no usa: Caddy no analiza JWK ni HTML. Además, solo son alcanzables desde el propio equipo. La CI no analiza la imagen de Caddy.
    - No hay `passwordBlacklist`.
    - En la producción local, el realm solo cambia al recrear el volumen de Keycloak.
- **L15 (2026-11-25, A3, prueba de carga):** permiso para la herramienta: «sí» a `grafana/k6:2.3.0@sha256:2dd4756e…`, ejecutada con `--no-usage-report` y verificando TLS contra la raíz de Caddy. Informe en `docs/seguridad/carga-parte-09.md`.
  - **Capacidad:** unas 200 peticiones/s sostenidas, con p95 por debajo de 15 ms. El techo está entre 300 y 350 peticiones/s, limitado por la CPU del hilo principal de Node. Sin errores ni 5xx: las peticiones se encolan. Ningún contenedor llega a sus límites de A4; el que más se acerca es Caddy, con 220 de 256 MiB a 400 peticiones/s.
  - **Límites de producción comprobados:** 20 escrituras por minuto, 60 peticiones por persona (luis no se ve afectado) y 200 escrituras por día.
  - **Recomendación:** mantener los cuatro límites. En la Etapa 4, `RATE_LIMIT_PER_MINUTE` ≈ 60 × personas activas, con un tope sugerido de 600/min. Lo decide el responsable.
  - **Inesperado:** las peticiones sin token reciben 401 sin consumir el cupo global. Es coherente con que mcp-use responda el 401 antes de los `server.use`, pero contradice el comentario de `src/http/rate-limit.ts`. Además, la imagen de pruebas es anterior a B1 y necesita `--build` antes de la prueba de alertas, y pepe está en el tope de 500 tareas.
- **L16 (2026-11-25, pausa y pendientes):**
  - **Petición del responsable:** «Anotalo como pendiente y haz commits». Documentos al día en `37f659f` (ASVS: 69 cumple, 20 parcial, 4 no cumple, 35 no aplica).
  - **Pendiente de la Parte 9, en el orden recomendado:**
    1. **C2:** ejecutar el laboratorio en Claude Desktop con pepe y luis (`docs/laboratorio/guion-c2.md`). Decisiones previas:
       - aprobar los dos servidores ficticios;
       - parar la producción local durante la prueba;
       - limpiar las unas 395 tareas de ZAP del entorno de pruebas;
       - decidir dónde se guardan los resultados.
    2. **B3:** ensayar un runbook en el entorno de pruebas; se propone `token-comprometido`.
    3. **B1:**
       - prueba controlada de alertas con `docker-compose.alertas.yml` (antes, `up -d --build`, porque la imagen de pruebas es anterior a B1);
       - registrar la tarea programada (`docs/monitorizacion.md` §4.3);
       - decidir el plazo de retención de los registros.
    4. **C3:** matriz V4 (11 filas), las tres puertas y la aceptación explícita de riesgos residuales:
       - hueco de inyecciones de ZAP;
       - CVE de Caddy;
       - sin `passwordBlacklist`;
       - ventana de revocación de 5 minutos;
       - peticiones sin token sin límite de cantidad;
       - el resto de los listados en `docs/asvs-nivel1.md`.
    5. Verificador independiente de toda la parte (hay cambios de seguridad y de la CI).
    6. Preparar la PR única: bundle, título, descripción y destino.
  - **Aplazado:**
    - **Z1:** Claude web y ChatGPT, hasta tener una URL pública.
    - Aplicar A4 a la producción local: el borde se aplica con `up -d`; el realm exige recrear el volumen de Keycloak y hay que planificarlo.
  - **Arrastrado:** `legacy: "reject"`, restaurar también la copia de Keycloak, el Inspector con OAuth y los 11 avisos informativos de la Parte 8.
  - **Partes siguientes (Etapa 4):** Parte 10, roles y autorización centralizada; Parte 11, catálogos e importación; Parte 12, cronómetros y reparto; Parte 13, informe mensual en Excel. En las Partes 10, 12 y 13 se vuelve a parar tras cada ciclo TDD (CLAUDE.md).
  - **Estado del equipo:** el entorno de pruebas `mcp-app-pruebas` está en marcha con el override de ZAP y la producción local está apagada.
- **L17 (2026-11-25, CI de la PR y reglas):**
  - **CI de la PR en borrador:** Trivy bloqueó la imagen por CVE-2026-124851 (`libzstd1`, alta, publicada después de fijar la imagen base). No lo causa la Parte 9. En `8bb4468` se actualiza la distroless a `sha256:a84242e7…`, que trae `1.5.7+dfsg-1+deb13u1` y el mismo Node 26.13.1. Trivy local da 0 altas y críticas. Con esto la CI está en verde. Además queda confirmado que la caché de Trivy de B2 funciona en Linux, con el usuario del runner.
  - **Reglas nuevas en `CLAUDE.md`:** el responsable respondió «Actualiza las reglas en claude» y, tras la propuesta, «si, añadelo». Las reglas:
    - una PR por parte y ramas encadenadas si la anterior sigue abierta;
    - agentes en paralelo, con los commits a cargo del orquestador;
    - herramientas externas fijadas por digest;
    - no tocar la configuración de gitleaks;
    - no ignorar en Trivy lo que tiene arreglo;
    - las pruebas, solo en `mcp-app-pruebas`, con sus secretos tratados como los de producción y sus ajustes relajados aparte.
