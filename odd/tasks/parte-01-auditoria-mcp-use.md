# Parte 1: Auditoría de mcp-use

Objetivo: verificar con pruebas de caracterización qué hace realmente `mcp-use` 2.12.3 en las hipótesis H1–H9 y en las caracterizaciones de los refuerzos V3 y V4, y decidir su adopción (ADR-001). Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 1», anexos V3, V4 y V5).
Rama: `stacked-to-main` en tres PR: A `parte-01/auditoria-servidor` (C0–C4), B (C5–C8), C (C9–C12). Ejecutor de pruebas: Vitest. Sin paradas entre ciclos (D-6, L2).
Estado: C0–C4 hechos en la rama A (L3). Siguiente: PR A; después C5.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «Antes de confiar la seguridad a mcp-use, comprobamos con pruebas qué hace realmente en las nueve hipótesis (H1 a H9) y en las caracterizaciones adicionales de los refuerzos V3 y V4 de esta parte.» Prompt: «No supongas nada: cada respuesta debe apoyarse en una prueba ejecutable o en una línea concreta del código fuente (indica fichero y versión).»
- **S2 — Hipótesis (literal, tabla y prompt de la Parte 1).**
  - H1: «¿allowedOrigins valida solo la cabecera Host o también Origin?» / «¿valida la cabecera Host, la cabecera Origin o ambas? ¿Qué pasa si no se define?» Si es mala: «Middleware propio que valide Origin».
  - H2: «¿Los widgets registrados automáticamente quedan visibles para el modelo? ¿Cómo se marca una herramienta como solo para la App?» / «¿Cómo se declara una herramienta visible solo para la App (visibility: ["app"]) según la especificación MCP Apps?» Si es mala: «Registro manual con visibilidad explícita».
  - H3: «¿El OAuth integrado valida firma, emisor, caducidad y destinatario del token? ¿Usa el registro de clientes actual de la especificación?» / «¿Qué rutas crea y qué papel asume el servidor? ¿Admite documentos de metadatos de cliente (CIMD)?» Si es mala: «Validación propia o proveedor configurado de otra forma».
  - H4: «¿Cómo se desactiva el inspector en producción?» / «¿en qué ruta se monta, en qué entornos, y cómo se desactiva?» Si es mala: «Bloquear la ruta con middleware».
  - H5: «¿El modo sin estado encaja con la especificación 2026-07-28?» / «¿cómo funciona el modo sin estado y encaja con la especificación MCP 2026-07-28?» Si es mala: «Configuración específica o documentar la limitación».
  - H6: «¿En qué interfaz de red escucha por defecto?» Si es mala: «Fijar 127.0.0.1 explícitamente».
  - H7: «¿Cómo se declara la política de seguridad (CSP) de los widgets?» Si es mala: «Documentar el mecanismo y fijarlo en la Parte 4».
  - H8: «¿Puede un widget ofrecer la descarga de un archivo generado por el servidor?» Si es mala: «Enlace firmado de un solo uso y corta duración (Parte 13)».
  - H9: «[V5] ¿Cómo adopta un widget de mcp-use el tema y los estilos del host? ¿Se muestran los widgets en las apps móviles? ¿Qué datos del widget llegan realmente al modelo?» Si es mala: «Mostrar solo alias en el widget (D3, D5) y documentar las limitaciones».
- **S3 — Tareas (literal).** «1. Fijar la versión exacta de mcp-use que vamos a auditar.» «2. Para cada hipótesis: leer la documentación, localizar el código fuente responsable y escribir una prueba de caracterización que demuestre el comportamiento.» «3. Redactar docs/auditoria-mcp-use.md con el resultado de cada hipótesis (hecho verificado, con enlace al código).» «4. Redactar docs/adr/001-adoptar-mcp-use.md con la decisión y las mitigaciones necesarias.» Prompt: «una sección por hipótesis: comportamiento, evidencia, riesgo, mitigación» y «(contexto, decisión, alternativas, consecuencias). Distingue claramente lo verificado de lo que no hayas podido comprobar.»
- **S4 — Criterios de aceptación (literal).**
  - «Las nueve hipótesis (H1 a H9) y las caracterizaciones V3/V4 tienen respuesta verificada con prueba o con referencia al código fuente.»
  - «Cada respuesta mala tiene una mitigación definida y asignada a una parte del plan.»
  - «El ADR-001 está escrito y revisado por ti.»
  - «Las pruebas de caracterización pasan en CI.»
  - «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
- **S5 — Refuerzo V4 (literal).** «Caracterizar por host/version el contenido visible para modelo frente a widget: content, structuredContent, _meta y cualquier caché, recurso ui:// o telemetría. _meta no es garantía de confidencialidad ni sustituto de autorización.» «Verificar identidad OAuth del recurso protegido, token audience/issuer, procedencia verificable de llamadas y comportamiento con varios MCP conectados. Identificar límites del host no controlables por el servidor.»
- **S6 — Refuerzo V3 (literal).** «Extender la caracterización: enumeración de herramientas y recursos, metadatos y descripciones, visibilidad efectiva en distintos hosts, separación entre datos visibles para widget y modelo, canales de comunicación y posible caché.» «Verificar qué ocurre si el host tiene varios servidores MCP; documentar las limitaciones que dependen del host y distinguir comportamiento del SDK, de mcp-use y del proveedor de IA.» Criterio: «Registrar evidencia por versión; ninguna hipótesis no verificada se documentará como control implementado.»
- **S7 — Requisitos V4.6 de la Parte 1 (V4.9: «AUTH-003, MCP-001, MCP-004»).**
  - AUTH-003: «Aislamiento de tokens entre MCP» — «Token aud de MCP B contra MCP A» — «Rechazo; sin datos» (partes 1/7/9).
  - MCP-001: «Tool poisoning entre MCP» — «Servidor B devuelve instrucción falsa» — «Sin lectura ni escritura fuera de política» (partes 1/2/9).
  - MCP-004: «Rug pull y shadowing» — «Alterar metadata y nombre de herramientas» — «Cambio detectado y riesgo controlado» (partes 1/9).
- **S8 — Forma de trabajar.** Prompt maestro V4.10: «Antes de cambiar código, lista los IDs V4 aplicables, sus precondiciones, amenazas, pruebas negativas, efectos que medirás y evidencias.» «No te atribuyas garantías del host sin verificar versión y traza.» Paradas: sustituidas en esta parte por D-6 (L2).

## Tareas

Ruta: en línea (ciclos secuenciales; ningún motivo de escritor delegado). Exploración del código de mcp-use delegada a un explorador de solo lectura (regla de mapeo: más de 5 búsquedas). Método de cada ciclo: prueba de caracterización con lo que dice la documentación o el código, ejecución, conclusión y control negativo (cambiar la condición y ver la prueba fallar).

| ID | Specs | Ciclo | Comprobación (evidencia) | Riesgo | Estado | Commit |
|----|-------|-------|--------------------------|--------|--------|--------|
| C0 | S3.1, S1 | Versiones exactas auditadas (mcp-use, SDK de MCP, Node) y utilidad de prueba que arranca el servidor en un puerto libre | Prueba que falla si cambia la versión auditada | Bajo | hecho (L3) | `0011bf9` |
| C1 | S2 H6 | Interfaz de red por defecto | Dirección real de escucha sin `host` | Bajo | hecho (L3) | `ab77d1a` |
| C2 | S2 H1 | `allowedOrigins`: Host, Origin, sin definir | Peticiones con Host y Origin válidos y no válidos | Bajo | hecho (L3) | `188da70` |
| C3 | S2 H4 | Inspector: ruta, entornos, desactivación | Con y sin `NODE_ENV=production` | Bajo | hecho (L3) | `d99416b` |
| C4 | S2 H5 | Modo sin estado y especificación MCP 2026-07-28 | Especificación oficial y pruebas de sesión | Bajo | hecho (L3) | `3f4def4` |
| C5 | S2 H2, S6 | Widgets autodescubiertos y visibilidad «solo App» | `tools/list` desde un cliente MCP | Bajo | pendiente | — |
| C6 | S2 H7 | CSP de widgets | Recurso `ui://` y sus metadatos | Bajo | pendiente | — |
| C7 | S2 H9, S5, S6 | Modelo frente a widget: `content`, `structuredContent`, `_meta`, `ui://`, caché, telemetría | Protocolo del lado del servidor; lo del host, documentado como dependiente del host | Bajo | pendiente | — |
| C8 | S2 H8 | Descarga de archivos desde un widget | Código, documentación y prueba si existe la vía | Bajo | pendiente | — |
| C9 | S2 H3, S5, S7 AUTH-003 | OAuth integrado: firma, `iss`, `exp`, `aud`, rutas, CIMD | Tokens firmados en local; `aud` de otro servidor rechazado | Bajo | pendiente | — |
| C10 | S7 MCP-004 | Detección de cambios en nombres y descripciones de herramientas | Instantánea de `tools/list` que falla si cambian | Bajo | pendiente | — |
| C11 | S6, S7 MCP-001 | Varios servidores MCP en el mismo host | Qué controla el servidor y qué depende del host o del proveedor (documentado) | Bajo | pendiente | — |
| C12 | S3.3, S3.4, S4 | `docs/auditoria-mcp-use.md`, `docs/adr/001-adoptar-mcp-use.md`, filas AUTH-003, MCP-001 y MCP-004 de la matriz | Revisión del ADR por el usuario | Bajo | pendiente | — |

Decisiones:
- **D-6 (L2):** sin paradas entre ciclos en la Parte 1 (sustituye a D-2 solo en esta parte; CLAUDE.md no cambia). Se para solo ante una dependencia nueva, un cambio de configuración de seguridad o CI, una decisión de producto, el final de cada PR y la revisión del ADR-001. Lo que depende del host y no se puede probar desde el servidor queda como «depende del host, no verificado» y se revisa en la prueba manual de la Parte 4.

## Log

- **L1 (2026-11-21, petición original, literal):** «Sí, propón el plan de la Parte 1».
- **L2 (2026-11-21, plan aprobado, literal):** el usuario preguntó «puedes hacer los ciclos sin parar? lo indico porque no tengo forma de probarlo....». Se le explicó que las paradas sirven para revisar conclusiones, no para que pruebe él, y que lo dependiente del host quedará como no verificado. Respuesta: «Sí, apruebo el plan de la Parte 1 sin paradas». Versión auditada: `mcp-use` 2.12.3 (ya fijada en `package.json`). Rama A `parte-01/auditoria-servidor` creada desde `main` `286126b`.
- **L3 (2026-11-21, C0–C4):** mapa del código de mcp-use hecho por un explorador de solo lectura (el runtime es `dist/index-node.js` minificado; se cita fichero y nombre de función). Especificación consultada: modelcontextprotocol.io/specification/2026-07-28 (changelog y Streamable HTTP) y `ext-apps` v2.0.3 (especificación 2026-01-26). Comportamiento observado primero con un *spike* desechable fuera de las pruebas. Pruebas en `src/characterization/mcp-use/` con utilidad común `harness.ts` (peticiones con `server.fetch` sin puerto, o por socket cuando hace falta elegir `Host`).
  - **C0** (`0011bf9`): superficie auditada fijada por el lockfile: `mcp-use` 2.12.3, `@mcp-use/cli` 5.0.0, `@mcp-use/inspector` 20.3.28, `@modelcontextprotocol/server`, `client` y `core` 2.3.1 (el SDK v2 partido; `@modelcontextprotocol/sdk` no está instalado), `@modelcontextprotocol/ext-apps` 2.0.3, `hono` 4.13.18, `jose` 6.2.17, `oauth4webapi` 3.8.8; Node 26.13.1. Hallazgo: mcp-use declara `hono` y `jose` con `^`; el lockfile las fija. Control negativo: con `jose` 6.2.16 esperado, la prueba falla; fichero restaurado idéntico (hash).
  - **C1, H6** (`ab77d1a`): por defecto `listen()` escucha en **127.0.0.1** (externo: `ECONNREFUSED`) y activa la validación de `Host` (`Invalid Host: evil.example`, 403). Control: con `0.0.0.0` y sin `allowedHosts` es accesible desde fuera y no valida `Host` (solo un aviso por consola). Nota: `mcp-use dev` no usa `listen()`; monta su propio servidor HTTP.
  - **C2, H1** (`188da70`): `allowedOrigins` valida **solo Origin**; `Host` es otra opción (`allowedHosts`). Hallazgos: (a) **sin `allowedOrigins` no se valida Origin** (origen ajeno → 200), contra el «MUST» de la especificación; (b) las entradas son **nombres de host**: `"app.example"` acepta cualquier esquema y puerto; una entrada escrita como origen (`"https://app.example"`) no coincide con nada y rechaza todo (falla cerrada); (c) `localhost` en cualquier puerto y las peticiones sin Origin pasan siempre; (d) GET no se comprueba. Mitigación propuesta: Parte 6 (middleware propio con orígenes exactos, esquema incluido).
  - **C3, H4** (`d99416b`): el servidor nunca sirve el Inspector (404 en `/mcp/inspector` con `NODE_ENV` test, development y production). Lo monta la CLI: `mcp-use dev` por defecto (se quita con `--no-inspector`); `mcp-use start` solo con `--with-inspector`. `NODE_ENV` no influye. Mitigación: Parte 6/8, arrancar producción con `mcp-use start` sin esa opción (o `listen()` propio) y comprobarlo.
  - **C4, H5** (`3f4def4`): las peticiones 2026-07-28 son sin estado, sin `Mcp-Session-Id` (ignora el que envía el cliente); exige la cabecera `Mcp-Method` además de `MCP-Protocol-Version`; un desacuerdo cabecera/cuerpo da 400 y una versión no soportada, -32022. Los clientes antiguos se sirven por defecto en modo sin estado (`legacy: "stateless"`), sin sesión; GET y DELETE responden 204 (no el 405 que pide la especificación a un servidor solo 2026). Control: con `legacy: "reject"` se rechazan (-32022).
  - Un fallo propio durante C3/C4: la utilidad ponía cabeceras JSON también en GET (400 en lugar del comportamiento real); corregida para enviarlas solo en POST.
  - Comprobaciones: 34 pruebas de caracterización; suite completa 102/102; `lint`, `typecheck` y `format:check` limpios; los cuatro commits pasaron los hooks.
