# Parte 4: Lectura y widget de lista (Etapa 1)hecho (L5) | `fede815` |hecho (L5) | `604a04c` |hecho (L5) | `d4bfa8b` |hecho (L5) | `602f2bf` |hecho (L5) | `d778e7d` |

Objetivo: herramienta `listar_tareas`, visible para el modelo y para la App, que abre el widget «Lista de tareas» con la lista y los filtros; dos proyecciones de respuesta mínimas; escape de todo el texto; CSP sin dominios externos. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 4», anexos V3, V4 y V5), `docs/auditoria-mcp-use.md` (H2, H7 y H9), `src/mcp/contracts.ts`, ADR-003, ADR-004 y `docs/ux/bocetos-widgets.md`.
Rama: `stacked-to-main` en tres PR: A `parte-04/servidor` (C0–C3), B `parte-04/widget` (C4–C6), C `parte-04/cierre` (C7 y cierre). Previsión: unas 1.000 líneas de autor. Ejecutor de pruebas: Vitest. Sin paradas entre ciclos (D-8 de la Parte 3, L2).
Estado: PR A completa en la rama `parte-04/servidor` del contenedor (C0–C3, revisión aprobada, L5–L6). Siguiente: PR A (la abre el usuario); después C4 en `parte-04/widget`.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «Al terminar esta parte verás tu primer MCP App funcionando: pides "muéstrame mis tareas" en el chat y aparece la lista interactiva dentro de la conversación.» Prompt: «Objetivo: listar_tareas, visible para el modelo y para la App, que abre el widget con la lista.»
- **S2 — Pruebas que guiarán el desarrollo (literal, del prompt de la parte).**
  1. «Integración: con un cliente MCP de pruebas, listar_tareas devuelve un resumen en texto para el modelo y datos estructurados con las tareas del usuario actual. Solo los campos necesarios.»
  2. «Integración: la herramienta declara el vínculo con el recurso ui:// del widget, y el recurso se sirve con el tipo MIME correcto.»
  3. «Integración: la CSP del widget no permite dominios externos. Declárala explícitamente.»
  4. «Componente: el widget muestra la lista y filtros por estado y prioridad.»
  5. «Componente, prueba de abuso: un título con \<img src=x onerror=alert(1)\> se muestra como texto.»
  6. «Componente: cambiar un filtro llama a listar_tareas con los argumentos correctos.»
  7. «Crea datos ficticios de ejemplo y explícame paso a paso cómo probarlo en el host de pruebas y en Claude Desktop.»
- **S3 — Identidad (literal).** «La identidad del usuario sale del contexto del servidor (en local, un valor fijo de configuración), nunca de los argumentos.»
- **S4 — Controles de seguridad (literal).** «escape de salida (XSS dentro del iframe), CSP vacía (fuga de datos desde el widget), datos mínimos en la respuesta (exposición innecesaria al modelo), identidad tomada del contexto del servidor y no de los argumentos (suplantación).»
- **S5 — Criterios de aceptación (literal).**
  - «Las siete pruebas pasan (la manual, comprobada por ti).»
  - «Sin un cliente compatible con Apps, la respuesta en texto sigue siendo útil.»
  - «Ningún uso de dangerouslySetInnerHTML ni de HTML sin sanear en el widget.»
  - «Has visto el widget funcionando en Claude Desktop con datos ficticios.»
  - «Puedes explicar qué recibe el modelo y qué recibe el widget.»
  - «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
  - Prompt: «Al terminar, explícame el recorrido completo de una petición: desde que escribo en el chat hasta que veo el widget.»
- **S6 — Refuerzo V4 (literal).** «Se permiten listados completos de tareas y datos operativos de varios técnicos bajo alias, solo dentro del ámbito aprobado; no se fuerza agregado para solicitudes de detalle autorizadas. Proyecciones de salida validadas campo a campo.» Aclaración V5: «Aplica desde la Etapa 4 (Partes 10 y 12): en la Etapa 1 hay un único usuario. Los campos autorizados para el modelo son los de D1.» Criterio: «Pruebas de ausencia de nombres reales, sub de IdP, credenciales, contenidos fuera de ámbito y excesos no solicitados en los canales efectivamente visibles al modelo.»
- **S7 — Refuerzo V3 (literal).** «Diseñar dos proyecciones de respuesta: resumen mínimo para el modelo y datos estrictamente necesarios para el widget. Verificar qué datos estructurados llegan realmente al host/modelo según el cliente.» «Tratar como no confiables títulos, descripciones y metadatos; probar HTML, Markdown, instrucciones de aparente autoridad, caracteres de control y formatos fragmentados, sin ejecutar código.» Criterio: «Una petición de lista no expone datos de terceros ni eleva autoridad del contenido devuelto. CSP y escape son controles del widget, no garantías de confidencialidad frente al host.»
- **S8 — Requisitos V4.6 de la Parte 4 (V4.9: «ALIAS-002, POL-003, MCP-003, UI-001»).**
  - ALIAS-002: «No exposición de identidad real» — «Inspeccionar content/structuredContent/\_meta/widget/Excel/logs» — «0 sub ni nombre completo en canales del modelo; nombre visible solo en el Excel (D3)» (partes 4/10/13).
  - POL-003: «Detalle multitécnico por alias» — «Solicitar equipo autorizado y ajeno» — «Detalle correcto, 0 registros ajenos» (partes 4/10/12).
  - MCP-003: «Respuesta mínima y volumen» — «Solicitar resultset masivo sin necesidad» — «Campos y límites establecidos» (partes 4/6/9).
  - UI-001: «No contenido activo» — «HTML/Markdown/URLs en tareas y widgets» — «Sin ejecución JS, CSP efectiva» (parte 4).
  - V4.9 (literal): «Los IDs asignados a las Partes 3 y 4 que dependen de alias o de varios técnicos (ALIAS-001, ALIAS-002, ALIAS-004 y POL-003) solo preparan el esquema en esas partes y se verifican en la Parte 10».
- **S9 — Decisiones aprobadas en L2 (supuestos de implementación, no requisitos del plan).**
  - D-1: dependencias `react`, `react-dom`, `@types/react`, `@types/react-dom` (ADR-003), `jsdom` y `@testing-library/react`, con versión exacta; se muestran versión y licencia antes de instalar.
  - D-2: en local, el servidor usa el repositorio en memoria con datos ficticios; el repositorio se inyecta, y PostgreSQL se conecta en la Parte 8 (el servicio `dev` sigue sin credenciales de la base, control de la Parte 0 y L7 de la Parte 3).
  - D-3: identidad en local por una variable de entorno validada con Zod al arrancar; nunca por argumentos.
  - D-4: sin paradas entre ciclos; se para ante dependencias, configuración de seguridad, decisiones del usuario o vulnerabilidades.
  - D-5: tres PR (A servidor, B widget, C cierre), confirmado por el usuario (L3).

## Tareas

Ruta: en línea (ciclos secuenciales; sin motivo para delegar escritura). Riesgo: C0 añade dependencias (item 5); C1 a C3 fijan qué datos salen hacia el modelo y el host (item 2): llevan revisión de Gentle-AI.

| ID | Specs | Ciclo | Comprobación | Estado | Commit |
|----|-------|-------|--------------|--------|--------|
| C0 | S5, S9 D-1 | Dependencias exactas; alarma de versiones auditadas; prueba que prohíbe `dangerouslySetInnerHTML` en `views/`; entorno `jsdom` solo para el widget (pasa a C4: se declara en cada prueba de componente) | Rojo visto, verde | hecho (L4) | `95644c4`, `6921dc9` |
| C1 | S2.1, S3, S4 | `listar_tareas` por un cliente MCP de pruebas: resumen en texto y `structuredContent` con solo los campos de `tareaPublica`; identidad del contexto del servidor | Rojo visto, verde | pendiente | — |
| C1b | S6, S7, S8 ALIAS-002 | Ningún canal visible al modelo lleva propietario, `sub`, nombres ni tokens; un argumento de propietario se rechaza | Rojo visto, verde | pendiente | — |
| C1c | S8 MCP-003 | Con más de 100 tareas devuelve 100 y el total | Rojo visto, verde | pendiente | — |
| C2 | S2.2 | Vínculo `ui://` en `_meta.ui.resourceUri` y MIME `text/html;profile=mcp-app` | Rojo visto, verde | pendiente | — |
| C3 | S2.3, S4 | CSP declarada explícitamente y sin dominios externos | Rojo visto, verde | pendiente | — |
| C4 | S2.4 | Widget: lista, filtros, «Mostrando X de Y» y lista vacía | Rojo visto, verde | pendiente | — |
| C5 | S2.5, S7, S8 UI-001 | HTML, Markdown, URLs, instrucciones de aparente autoridad y caracteres de control se muestran como texto | Rojo visto, verde | pendiente | — |
| C5b | S5, S7 | El resumen para el modelo presenta títulos y descripciones como dato, útil sin cliente de Apps | Rojo visto, verde | pendiente | — |
| C6 | S2.6 | Cambiar un filtro llama a `listar_tareas` con los argumentos correctos | Rojo visto, verde | pendiente | — |
| C7 | S2.7, S5 | Datos ficticios y guía para el host de pruebas y Claude Desktop; prueba manual del usuario | Comprobación del usuario | pendiente | — |
| CI | S5, S8 | Cierre: suite, cobertura, matriz y recorrido de una petición | Evidencia nueva | pendiente | — |

## Log

- **L1 (2026-11-22, petición original, literal):** «Sí, propón el plan de la Parte 4».
- **L2 (2026-11-22, plan propuesto y aprobado):** plan con 3 PR, ciclos C0–C7 y cuatro decisiones (S9 D-1 a D-4). Antes de proponer se comprobó: `index.ts` sin herramientas; no existe `views/`; `react` y `react-dom` no instalados (ADR-003 exige permiso al instalarlos); `src/mcp/contracts.ts` ya define `listarTareasEntrada`, `listarTareasSalida` y `tareaPublica` (sin propietario); H2 (`view: { name }` exige `outputSchema`; recurso `ui://views/<nombre>.html`, MIME `text/html;profile=mcp-app`) y H7 (CSP en `view.csp`; las variables `CSP_*` la amplían; mitigación en la Parte 8). Pendiente de verificar en C7: cómo se conecta Claude Desktop a un servidor HTTP local.
- **L3 (2026-11-22, número de PR, literal):** usuario: «Porque me haces 3 PR? Me gustaria hacer una con el cierre...». Se explicaron los motivos (unas 400 líneas por PR revisable; riesgos distintos en servidor y widget) y la alternativa. Decisión: «Mantén el plan original, 3 PR. Me parecen bien.»
- **L4 (2026-11-22, C0, dependencias y prohibición de HTML sin sanear):** usuario: «Sí, instala los 7 paquetes». La sesión de Claude Code corre en Windows y Docker Desktop estaba apagado; el usuario apagó open-webui (puerto 3000) y levantó `mcp-app-dev` («He apagado open-webui, para liberar el puerto 3000 y he levantado mcp-app-dev (dev-1, db-1 y firewall-1). Revisalo.»). Los comandos se ejecutan dentro de `dev-1` con `docker exec` (instalación aislada y commits con hooks); la rama `parte-04/servidor` se creó en el git del contenedor y la creada por error en el git de Windows se borró (apuntaba a `ee6889c`, sin commits).
  - **Dependencias** (`95644c4`): `react` y `react-dom` 19.3.1; `@types/react` y `@types/react-dom` 19.3.0, `jsdom` 30.1.3 (no la 31.0.1, publicada hace 9 días), `@testing-library/react` 16.3.3 y su par `@testing-library/dom` 10.4.2, todas exactas (`save-exact=true`). Ningún paquete nuevo tiene scripts de instalación; licencias de los transitivos: MIT, ISC, BSD-2/3, Apache-2.0, MIT-0, CC0-1.0 y BlueOak-1.0.0; `npm audit`: 0 vulnerabilidades. `vite` 8.1.6 y `@vitejs/plugin-react` 6.0.5 ya venían con `@mcp-use/cli` 5.0.0. Alarma de versiones: `react` y `react-dom` añadidas; RED 4 contra el `package-lock.json` anterior (con `git stash`), GREEN 15.
  - **HTML sin sanear** (`6921dc9`): `src/security/unsafe-html-sinks.ts` detecta `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` y `document.write`; `test/security/unsafe-html-sinks.test.ts` lo prueba y recorre `views/`. RED 5 con un esqueleto vacío; GREEN 8. Control negativo: un fichero plantado en `views/` con `dangerouslySetInnerHTML` hace fallar el recorrido; borrado después.
  - El entorno `jsdom` no necesita configuración global: se declara en cada prueba de componente (C4).
  - Comprobaciones: suite 300/300 (39 ficheros); `lint`, `typecheck` y `format:check` limpios; los dos commits pasaron los hooks (gitleaks sin fugas).
- **L5 (2026-11-22, C1 a C3, PR A):** comandos dentro de `dev-1` con `docker exec`. API de mcp-use 2.12.3 comprobada en `dist/tools.d.ts`: entrada en `inputSchema` (Zod 4, validada por el SDK antes de la función); con `outputSchema`, la respuesta debe traer `structuredContent` y el SDK la valida.
  - **C1** (`fede815`): `src/mcp/task-projection.ts` (proyección campo a campo a `tareaPublica`, validada con `listarTareasSalida`; tipos con `z.infer`, sin tocar `contracts.ts`) y `src/mcp/tools/list-tasks.ts` (`registerListTasks` con el servicio y `currentSubject` inyectados; resumen en texto; `readOnlyHint`). `test/mcp/list-tasks.test.ts` reutiliza `callModern` de la Parte 1. RED 4 con un registro vacío; GREEN 4. El lint pidió `String(total)` en la plantilla (no se desactivó la regla).
  - **C1b** (`604a04c`): la respuesta entera (content, structuredContent y _meta) no contiene el id del propietario, la tarea ajena ni las palabras owner, propietario, subject o deleted; los argumentos `propietario`, `owner_id`, `subject` y `usuario` se rechazan (`isError: true`, texto del SDK «Input validation error: Invalid arguments for tool listar_tareas: Unrecognized key: "propietario"»). Pasaron a la primera (C1 ya lo cumplía); dos controles negativos: meter `owner` en la proyección hace fallar 5 (también porque el SDK valida la salida contra `outputSchema`: dos barreras) y tomar la identidad del argumento con una entrada no estricta hace fallar las 4 de rechazo.
  - **C1c** (`d4bfa8b`): con 230 tareas, 100 y `total: 230` (el tope ya venía del dominio); RED 1 en el aviso del resumen, GREEN: «Se muestran 100. Filtra por estado o prioridad para ver el resto.»
  - **C2** (`602f2bf`): `view: { name: "lista-tareas" }`; `_meta.ui.resourceUri` = `ui://views/lista-tareas.html` y MIME `text/html;profile=mcp-app`. En las pruebas, `__primeViews` simula la vista construida (como en la Parte 1). RED 1 (el vínculo); el MIME lo pone mcp-use.
  - **C3** (`d778e7d`): `LIST_VIEW_CSP` con las cuatro listas vacías y `LIST_VIEW_PERMISSIONS = {}` declarados explícitamente. mcp-use siempre añade el origen del servidor a `connectDomains` y `resourceDomains`: una CSP literalmente vacía no es posible; la prueba exige solo ese origen y ningún marco ni base, y ningún permiso del sandbox (cámara, micrófono, ubicación, portapapeles; ext-apps `spec.types.d.ts`). RED 1 (la declaración); las otras dos protegen ante regresiones. El control negativo de un dominio externo lo bloqueó el clasificador de permisos (el `git checkout` habría descartado cambios sin commit); se omitió: la prueba compara la lista exacta.
  - Comprobaciones: suite 316/316 (40 ficheros); `lint`, `typecheck`, `format:check` y `npm audit` limpios; todos los commits pasaron los hooks. Aviso: el texto de rechazo del SDK repite el nombre del campo desconocido (no es un dato sensible: lo envió el propio cliente y el esquema es público); se revisa con el tratamiento de errores de la Parte 6.
- **L6 (2026-11-22, revisión de la PR A):** Gentle-AI `assess` con escalada del item 2 → `high`; lentes riesgo y fiabilidad; consentimiento del usuario: «Revisar este cambio». Resultado `approved`, confirmado (`authority: burned`), con 6 avisos sin bloqueo:
  - R3-estado-filter-untested (la prueba de filtros solo enviaba `prioridad`): arreglado (`896051e`) con pruebas del filtro de estado y de los dos combinados; control negativo (copia de seguridad en `/tmp`): sin la traducción del estado fallan las 2.
  - R1-summary-untrusted-title y R3-summary-untrusted-newlines (un título con saltos de línea puede falsificar líneas del resumen): C5b.
  - R1-sink-detector-gaps y R3-sink-detector-gaps (acceso con corchetes a `innerHTML`, `srcdoc`, `setHTMLUnsafe`, `createContextualFragment`, `DOMParser.parseFromString`, URL `javascript:`): se amplía el detector en C5.
  - R3-views-walk-vacuous (sin `views/`, el recorrido pasa sin comprobar nada): en C4 se exige que exista.
