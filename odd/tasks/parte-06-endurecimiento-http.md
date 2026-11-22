# Parte 6: Endurecimiento del servidor HTTP

Objetivo: sustituir los valores cómodos por defecto de mcp-use por una configuración segura, explícita y comprobada con pruebas. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 6», refuerzos V3 y V4), `docs/auditoria-mcp-use.md` (H1, H4, H5, H6), `docs/amenazas.md` (AM-05, AM-06, AM-08, AM-09, AM-10, AM-14).
Rama: `stacked-to-main` en tres PR: A `parte-06/config-red` (C1–C5), B `parte-06/limites-errores` (C6–C8), C `parte-06/auditoria-cierre` (C9–C11). Previsión: unas 1.200 líneas de autor. Ejecutor de pruebas: Vitest. Parada tras cada ciclo (CLAUDE.md: «siempre en las Partes 6, 7, 10, 12 y 13»).
Estado: C1 y C2 hechos. Ciclos seguidos sin paradas hasta el final de cada PR (L5). C3 en curso.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «En esta parte sustituimos los valores cómodos por defecto de mcp-use por una configuración segura, explícita y comprobada con pruebas.» Prompt: «Objetivo: configuración segura y explícita, comprobada con pruebas. Si la auditoría concluyó que mcp-use no valida la cabecera Origin, implementa un middleware propio para ello.»
- **S2 — Pruebas que guiarán el desarrollo (literal, del prompt de la parte).**
  1. «Validación de la configuración al arrancar con Zod; valor inválido = el servidor no arranca.»
  2. «En local, escucha solo en 127.0.0.1.»
  3. «Abuso: Origin presente y no permitido -> 403; sin Origin -> se acepta.»
  4. «Abuso: Host no permitido -> rechazado.»
  5. «CORS restringido a la lista de orígenes permitidos (configurable por entorno).»
  6. «Abuso: límite de peticiones por minuto -> 429; cuerpo demasiado grande -> 413.»
  7. «Errores: mensaje genérico con identificador de correlación; detalle solo en el registro interno.»
  8. «Auditoría de cada escritura (usuario, acción, id de tarea, fecha), sin datos sensibles.»
  9. «Inspector desactivado con NODE_ENV=production.» Reformulada según la auditoría H4 (`docs/auditoria-mcp-use.md`, «`NODE_ENV` no influye») y ADR-001: el arranque de producción no monta el inspector (404).
- **S3 — Controles de seguridad (literal).** «validación de Origin y Host (DNS rebinding), CORS restringido, limitación de peticiones y tamaño (denegación de servicio), errores genéricos (divulgación de información), auditoría (repudio), inspector desactivado (superficie de ataque innecesaria).»
- **S4 — Criterios de aceptación (literal).**
  - «Las nueve pruebas pasan.»
  - «Todas las opciones de seguridad de mcp-use están escritas de forma explícita en la configuración.»
  - «Los registros no contienen tokens, contraseñas ni el contenido completo de las tareas.»
  - «Has revisado el código con la lista de comprobación de ASVS nivel 1 para configuración, errores y registros.»
  - «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
  - Prompt: «Antes de añadir cualquier biblioteca (limitación de peticiones, registros), pídeme permiso y justifícala. Al terminar, explícame qué ataque bloquea cada control.»
- **S5 — Refuerzo V4 (literal).** «Auditoría sin tokens ni nombres reales innecesarios; registrar pseudónimo técnico o ID interno, actor, acción, resultado, recurso, correlación y justificación de acceso excepcional, con controles de retención.» Criterio: «Verificar diferencias por host/origen, protección contra replay y límites de consulta/exportación; no confiar en una cabecera que declare la procedencia widget/modelo.»
- **S6 — Refuerzo V3 (literal).** «Añadir políticas de seguridad por ruta y tipo de herramienta, límites de concurrencia y volumen, encabezados apropiados de caché, trazabilidad sin contenidos personales y protección específica de descargas.» «Asegurar que la auditoría identifique origen de invocación cuando sea verificable, sujeto, acción, resultado y correlación sin registrar prompts íntegros, tokens ni datos laborales innecesarios.» Criterio: «Una llamada emitida desde un contexto manipulado recibe los mismos controles que cualquier otro cliente.»
- **S7 — Requisitos de la matriz V4 de la Parte 6 (V4.9: «ALIAS-006, AUTH-007, INT-002, MCP-003»).** ALIAS-006 (auditoría de excepciones: «Actor, justificación, recurso, resultado, tiempo»), AUTH-007 (sin secretos en prompts ni registros), INT-002 («frecuencia en la Parte 6»), MCP-003 («límites de frecuencia en la Parte 6»).
- **S8 — Amenazas.** AM-14 (literal): límite de escrituras por persona «del orden de 20 escrituras por minuto y un tope diario, con valores exactos fijados en la Parte 6»; prueba: el límite por persona devuelve 429 aunque no se haya alcanzado el general. AM-09: middleware propio de Origin con orígenes exactos, además de `allowedHosts` y escucha en 127.0.0.1 (mcp-use deja pasar siempre `localhost`, H1). H5: valorar `legacy: "reject"`.
- **S9 — Decisiones aprobadas en L2 (supuestos de implementación, no requisitos del plan).**
  - D-1: sin dependencias nuevas; límite de peticiones, límite de tamaño e identificador de correlación con middlewares propios (`server.use`) y `node:crypto`.
  - D-2: valores propuestos: cuerpo máximo 64 KB; 120 peticiones por minuto en general; 20 escrituras por minuto y 200 al día por persona.
  - D-3: auditoría en Postgres, tabla de solo inserción con purga por plazo de retención configurable. Campos: fecha, identificador interno del usuario (nunca nombres), acción, herramienta, id de tarea, resultado (correcto, denegado o error) y correlación; sin títulos, descripciones ni tokens. La migración es riesgo alto (ítem 1).
  - D-4: el mensaje de error genérico pasa a incluir el identificador de correlación (riesgo ítem 3, contrato que muestra el widget).

## Tasks

| ID | Specs | Ruta | Tarea | Estado | Commit |
| --- | --- | --- | --- | --- | --- |
| C1 | S2.1, S4 | inline | Configuración validada con Zod al arrancar; inválida = no arranca | hecho (L3) | `c747c98` |
| C2 | S2.2, S8 | inline | Escucha explícita en 127.0.0.1 | hecho (L4) | commit «feat: declare the bind host and port explicitly» |
| C3 | S2.3, S8 | inline | Middleware de Origin exacto: 403; sin Origin, aceptada | hecho (L6) | commit «feat: reject foreign Origin headers with an exact-origin guard» |
| C4 | S2.4 | inline | `allowedHosts`: Host no permitido rechazado | hecho (L7) | commit «feat: validate the Host header on every bind address» |
| C5 | S2.5, S6, S8 | inline | CORS explícito, `legacy: "reject"`, `Cache-Control: no-store` | pendiente | — |
| C6 | S2.6 | inline | Cuerpo demasiado grande: 413 | pendiente | — |
| C7 | S2.6, S7, S8 | inline | Límite general y por persona: 429 | pendiente | — |
| C8 | S2.7 | inline | Error genérico con identificador de correlación | pendiente | — |
| C9 | S2.8, S5, S6 | inline | Auditoría de escrituras en Postgres con retención | pendiente | — |
| C10 | S2.9 | inline | El arranque de producción no monta el inspector | pendiente | — |
| C11 | S4, S7 | inline | Cierre: ASVS nivel 1, matriz, prueba manual, Snyk y explicación | pendiente | — |

## Log

- **L1 (2026-11-22, petición original, literal):** «Mergeado, actualiza el proyecto y propón el plan de la Parte 6».
- **L2 (2026-11-22, plan aprobado, literal):** «Sí, apruebo el plan con Postgres, sigue». `main` en `15ced39` (PR #32). Mapa previo: mcp-use 2.12.3 ofrece `host`, `allowedHosts`, `allowedOrigins`, `legacy`, `cors` y `server.use` (middleware Hono y `mcp:tools/call`), sin límite de peticiones ni de tamaño (`node_modules/mcp-use/dist/config.d.ts:114-240`, `server.d.ts:47-307`). Ruta inline en todas las tareas: sin unidades paralelas ni motivo de escritor delegado. Punto a confirmar en C9: el servidor usa el repositorio en memoria hasta la Parte 8 (D-2 de la Parte 4), así que la auditoría en Postgres adelanta la conexión a la base de datos del servidor.
- **L3 (2026-11-22, C1):** rama `parte-06/config-red`. `test/config/server-config.test.ts`: valores por defecto explícitos (`127.0.0.1`, 3000, orígenes locales exactos), valores válidos del entorno, 14 valores inválidos de `HOST`, `PORT` y `ALLOWED_ORIGINS` (comodín, sin esquema, barra final, ruta, otro esquema, credenciales) con un error que nombra la variable y no repite el valor, e `index.ts` que no arranca con `PORT` inválido. RED: el módulo no existía. GREEN: `src/config/server-config.ts` (Zod; origen exacto = `new URL(x).origin === x`) y la llamada al arrancar en `index.ts`. Suite 566/566 (64 ficheros); `lint`, `typecheck` y `format:check` limpios. El contenedor no define `HOST`, `PORT` ni `ALLOWED_ORIGINS`: se usan los valores por defecto.
  - Usuario: «Sí, apruebo el diff, haz el commit y sigue». Commit `c747c98`; los hooks pasaron (tipos y secretos). Snyk no se pudo ejecutar: la herramienta no tiene sesión iniciada (no se piden credenciales); queda para C11.
- **L4 (2026-11-22, C2):** `mcp-use start` lee el host así: `--host`, `HOST`, `server.host` (configuración de MCPServer), `127.0.0.1` (`@mcp-use/cli/dist/start-*.js`, función de arranque). `test/server-listen.test.ts`: el servidor de `index.ts` declara host `127.0.0.1` y puerto 3000, y escucha solo en `127.0.0.1` (desde la IP externa del contenedor, `ECONNREFUSED`). RED: `server.host` era `undefined` (dependía del valor por defecto de mcp-use); la prueba de escucha ya pasaba por ese valor por defecto y queda como guardia. GREEN: `host` y `port` de la configuración validada en `new MCPServer(...)`. Suite 568/568 (65 ficheros); `lint` y `typecheck` limpios.
  - Comprobación diferencial de `mcp-use dev` en el contenedor: con el código anterior (copia de `c747c98` en un directorio temporal) y con el nuevo, el servidor de desarrollo escucha en `127.0.0.1:3000` y desde Windows no responde (código 000); con `HOST=0.0.0.0` escucha en todas las interfaces y mcp-use avisa: «--host 0.0.0.0 serves beyond this machine without Host validation or authentication». Sin cambio de comportamiento; para la prueba manual desde Windows hace falta `HOST=0.0.0.0`, que C4 debe acompañar de `allowedHosts`.
- **L5 (2026-11-22, decisión del responsable sobre las paradas, literal):** «Sí, apruebo el diff, haz el commit. Puedes seguir haciendo todos los ciclos y no preguntando uno a uno. Al final de PR, haceme un resumen. Solo parar cuando se quede bloqueado por una decicisión bloqueante.» Sustituye, para esta parte, la parada tras cada ciclo de CLAUDE.md.
- **L6 (2026-11-22, C3):** `test/http/origin-guard.test.ts` contra el servidor de `index.ts`: sin Origin, 200; los dos orígenes permitidos exactos, 200; `localhost` en otro puerto, otro esquema y un origen con ruta, 403 genérico; un dominio ajeno y `null`, 403; un `DELETE` con origen ajeno, 403. RED: 6 de 9 fallaban (todo se aceptaba). GREEN: `src/http/origin-guard.ts` (`server.use`, compara el origen completo con la lista validada; GET y HEAD pasan, como en mcp-use, porque los iframes aislados piden sus recursos con `Origin: null`) y `allowedOrigins` de mcp-use escrito de forma explícita con los nombres de host de la lista. Hallazgo: la comprobación de mcp-use se ejecuta antes que el middleware propio y responde a los hosts ajenos con un 403 JSON-RPC que repite el host recibido («Invalid Origin: evil.example», «Invalid Origin header: null»); no es detalle interno (lo envió quien llama), así que el middleware propio responde con la misma forma JSON-RPC y el mensaje «Solicitud no permitida.». Suite 577/577 (66 ficheros); `lint`, `typecheck` y formato limpios.
- **L7 (2026-11-22, C4):** nueva variable `ALLOWED_HOSTS` (por defecto `localhost,127.0.0.1`; nombres de host sin puerto ni esquema, porque `allowedHosts` de mcp-use no distingue puertos), escrita de forma explícita en `allowedHosts`. `test/http/host-guard.test.ts`: escuchando en `127.0.0.1` y en `0.0.0.0`, un Host ajeno recibe 403; en `0.0.0.0`, `localhost` y `127.0.0.1` no se rechazan por Host. Configuración: cinco valores inválidos de `ALLOWED_HOSTS`. RED: 8 fallos, entre ellos el hueco de H6 (en `0.0.0.0` se aceptaba `Host: evil.example`). GREEN. Efecto encontrado: con `allowedHosts`, mcp-use también valida el Host en `server.fetch` y rechaza las peticiones sin cabecera Host («Missing Host header»); el arnés de pruebas (`send`) envía ahora `host: localhost`, como cualquier petición HTTP/1.1 real. Así queda cubierto el requisito de C2 «En contenedor, `0.0.0.0` solo junto con `allowedHosts`»: la lista siempre se pasa. Suite 586/586 (67 ficheros); `lint` y `typecheck` limpios.
