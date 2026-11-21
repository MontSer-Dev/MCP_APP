# Parte 2: Diseño detallado y modelo de amenazas

Objetivo: dejar por escrito la arquitectura, los límites de confianza, las amenazas con su mitigación, la matriz de acceso, los contratos Zod de las cinco herramientas, la estructura de carpetas, los ADR abiertos, los borradores de privacidad y los bocetos de los widgets, antes de programar la lógica. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 2», anexos V3, V4 y V5), `docs/auditoria-mcp-use.md` y `docs/adr/`.
Rama: `stacked-to-main` en tres PR: A `parte-02/arquitectura-amenazas` (T1–T3), B (T4–T5), C (T6–T9). Ejecutor de pruebas: Vitest. Paradas tras cada punto (D-2 y prompt de la parte).
Estado: T1–T3 aprobadas en la rama A (L3, L5, L6). Siguiente: PR A; después T4 en la rama B.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo y regla de la parte (literal).** «Antes de programar la lógica, dejamos por escrito la arquitectura, los contratos de cada herramienta y las amenazas con su mitigación». Prompt: «En esta parte NO se escribe código de producción, solo documentación y esquemas.» «Detente tras cada punto y espera mi revisión.»
- **S2 — Tareas (literal).**
  1. «Redactar docs/arquitectura.md: componentes, flujos de datos y límites de confianza.» Prompt: «componentes (host, widget, servidor mcp-use, dominio, persistencia, proveedor de identidad en la Etapa 3), flujos de datos y límites de confianza. Incluye un diagrama en Mermaid.»
  2. «Completar docs/amenazas.md con la tabla STRIDE definitiva, usando lo aprendido en la Parte 1.» Prompt: «STRIDE más OWASP Top 10 para aplicaciones LLM (inyección de prompts, salida insegura, agencia excesiva). Para cada amenaza: ejemplo concreto en este proyecto, mitigación, parte del plan donde se implementa y prueba de abuso que la verificará.»
  3. «Definir los contratos Zod de las cinco herramientas (entrada, salida, errores), aún sin implementarlas.» Prompt: «listar_tareas, crear_tarea, completar_tarea, editar_tarea y borrar_tarea» … «Ninguna herramienta acepta identificadores de usuario como argumento.»
  4. «Proponer la estructura de carpetas: src/dominio, src/persistencia, src/mcp, src/seguridad, el widget y tests.» Prompt: «explica qué va en cada una y por qué.»
  5. «Escribir los ADR de las decisiones abiertas: cliente de PostgreSQL y herramienta de migraciones, React o JavaScript sin framework para el widget, y transporte en local (stdio o HTTP).» Prompt: «compara al menos dos alternativas con ventajas, inconvenientes e implicaciones de seguridad.»
- **S3 — Ampliaciones (literal).** Etapa 4: «el diseño de esta parte ya contempla el modelo de datos completo (clientes, presupuestos, sesiones de tiempo y usuarios con rol y responsable) y una función de autorización centralizada». UX: «se bocetan los widgets (lista de tareas y, para la Etapa 4, «Mi trabajo», «Mi equipo», «Catálogos», «Periodos» e informe) y se revisan contigo antes de programarlos». Controles: «cada amenaza queda asignada a una parte del plan y a una prueba de abuso concreta. Ninguna amenaza se queda "para más adelante" sin dueño.»
- **S4 — Criterios de aceptación (literal).**
  - «Cada amenaza tiene mitigación, parte del plan asignada y prueba de abuso prevista.»
  - «Los cinco contratos Zod están definidos y revisados por ti.»
  - «Los ADR están escritos con alternativas y motivos.»
  - «Puedes explicar con tus palabras dónde están los límites de confianza.»
  - «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
- **S5 — Refuerzo V4 (literal).** «Ampliar STRIDE con matriz de finalidad y sensibilidad, herramientas cruzadas, tool shadowing, rug pull, confused deputy, reconstrucción por consultas diferenciales y abuso de capacidades autorizadas.» Criterio: «Para cada amenaza documentar fuente, precondición, permiso requerido, efecto observable, mitigación, prueba reproducible y riesgo residual.»
- **S6 — Refuerzo V3 (literal).** «Incorporar S1: amenazas de tool poisoning, inyección indirecta y entre servidores MCP, manipulación de instrucciones de agentes, elevación por encadenamiento de herramientas, filtración contextual y acceso excesivo a resultados.» «Definir S2: matriz actor × herramienta × recurso × rol × impacto; diferenciar llamadas del modelo y del widget cuando corresponda, con decisiones de autorización en servidor. Una confirmación del widget no equivale por sí misma a una prueba de intención humana.» Criterio: «Para cada amenaza: fuente, activo, frontera de confianza, precondiciones, mitigación preventiva, prueba negativa y residual aceptado por persona responsable.»
- **S7 — Requisitos V4.6 de la Parte 2 (V4.9: «MCP-001, MCP-002, PRIV-003»).**
  - MCP-001: «Tool poisoning entre MCP» — «Servidor B devuelve instrucción falsa» — «Sin lectura ni escritura fuera de política».
  - MCP-002: «No fuga por argumentos externos» — «Inducir transferencia hacia buscar externo» — «No datos fuera del flujo aprobado».
  - PRIV-003: «Detección de reidentificación» — «Combinar alias con fechas y catálogos» — «Riesgo evaluado y medidas documentadas».
- **S8 — Privacidad (V5, Parte 0).** Las plantillas de `docs/privacidad/` e `docs/identidad/`: «Su contenido se elabora en la Parte 2 (diseño) y se completa en la Parte 10».
- **S9 — Idioma de los artefactos (decisión del usuario, L2).** «El nombre de las carpetas me da igual que esten en inglés, pero los decisiones, instrucciones y comentarios, quiero que vayan en español». Aplicación aprobada: carpetas, ficheros e identificadores en inglés; nombres de herramientas y sus campos en español (como el plan); comentarios, descripciones de pruebas, documentos y decisiones en español neutro; commits en inglés; los comentarios existentes en inglés se traducen al tocar cada fichero.

## Tareas

Ruta de todas las tareas: en línea (secuenciales; sin motivo para delegar escritura). TDD solo en T4 (único código); el resto es documentación con revisión del usuario.

| ID | Specs | Tarea | Comprobación | Estado | Commit |
|----|-------|-------|--------------|--------|--------|
| T1 | S2.1, S3 | `docs/arquitectura.md`: componentes, flujos, límites de confianza, diagrama Mermaid, modelo de datos de la Etapa 4 y diseño de la función de autorización | Revisión del usuario | hecho (L3): aprobada | `ea450da` |
| T2 | S2.2, S5, S6, S7 | `docs/amenazas.md`: STRIDE + OWASP LLM + ampliaciones V3/V4, con todos los campos por amenaza | Revisión del usuario; cada amenaza con parte y prueba | hecho (L4–L5): aprobado | `bf09af0`, `4736c6b` |
| T3 | S6 (S2) | `docs/seguridad/matriz-acceso.md`: actor × herramienta × recurso × rol × impacto, modelo frente a widget | Revisión del usuario | hecho (L6): aprobada | `eae7aae` |
| T4 | S2.3, S9 | Contratos Zod de las cinco herramientas (`src/mcp/contracts.ts`), un ciclo TDD por herramienta | Rojo visto, verde, revisión del usuario | pendiente | — |
| T5 | S2.4 | Estructura de carpetas y su motivo | Revisión del usuario | pendiente | — |
| T6 | S2.5 | ADR-002 (PostgreSQL y migraciones), ADR-003 (widget), ADR-004 (transporte local) | Revisión del usuario | pendiente | — |
| T7 | S7, S8 | Borradores de privacidad, PRIV-003 y MCP-002 | Revisión del usuario | pendiente | — |
| T8 | S3 | Bocetos de los widgets (lista y Etapa 4) | Revisión del usuario | pendiente | — |
| T9 | S4, S7 | Filas MCP-001, MCP-002 y PRIV-003 de la matriz; cierre con `/cerrar-parte` | Evidencia de cada criterio | pendiente | — |

## Log

- **L1 (2026-11-21, petición original, literal):** «Mergeado, propón el plan de la Parte 2».
- **L2 (2026-11-21, plan aprobado, literal):** decisión de idioma: «El nombre de las carpetas me da igual que esten en inglés, pero los decisiones, instrucciones y comentarios, quiero que vayan en español». Aprobación: «Sí, apruebo el plan de la Parte 2». Desviación consciente del plan: carpetas en inglés (`src/domain`, `src/persistence`, `src/mcp`, `src/security`) en lugar de `src/dominio`, `src/persistencia`, `src/seguridad`, por coherencia con el código existente; los nombres de herramientas y campos siguen el plan. Rama A creada desde `main` `79232d3`.
- **L3 (2026-11-21, T1 aprobada, literal):** `docs/arquitectura.md` (`ea450da`): 12 componentes, 7 límites de confianza (LC1–LC7), 4 flujos, capas, función `autorizar()` con política por etapa y modelo de datos (tarea y las 11 entidades de la Etapa 4, sacadas de la figura del plan `docs/plan/media/image2.png`). Usuario: «Sí, apruebo la arquitectura, sigue con T2». Nota para T2/T4: el permiso temporal de borrado no prueba intención humana si el host no oculta la herramienta (H2), porque el modelo vería el permiso; se propone combinarlo con visibilidad «solo App» y borrado lógico auditado (D8) para que un borrado indebido sea reversible.
- **L4 (2026-11-21, T2: medidas adicionales, literal):** `docs/amenazas.md` (`bf09af0`): 24 amenazas (STRIDE, OWASP LLM y ampliaciones V3/V4), cada una con fuente, activo, límite de confianza, precondición, permiso, efecto observable, mitigación, parte, prueba de abuso y riesgo residual; matriz de finalidad y sensibilidad; propuesta de borrado lógico con permiso temporal para T4. El usuario pidió explicación sencilla de AM-14, AM-15, AM-17 y AM-21 y preguntó «Se puede segurizar para que no ocurran?». Respuesta: no se pueden eliminar del todo porque el modelo y el host están fuera de control; opciones presentadas: mantener el plan con medidas baratas, o modelo solo de lectura (descartado por su coste: pierde crear y completar desde el modelo, objetivo de la Etapa 2). Decisión: «Sí, el plan con las dos medidas y la regla de uso». Añadido: límite de escrituras por persona (AM-14, valores en la Parte 6, con su prueba), registro que rechaza nombres repetidos (AM-17, Parte 4) y regla de uso RU-1 (AM-15, AM-21: no conectar en la misma conversación servidores MCP de origen desconocido; guía de la Parte 9).
- **L5 (2026-11-21, T2 aprobada, literal):** a la pregunta «¿Apruebas el modelo de amenazas y aceptás estos riesgos residuales?», el usuario respondió: «Sí, apruebo el modelo de amenazas, sigue con T3». Residuales aceptados: AM-11, AM-12, AM-14, AM-15, AM-17 (solo entre servidores), AM-21 y AM-23; AM-20 sigue pendiente (T7 y Parte 10). Estado de `docs/amenazas.md` actualizado. T3: `docs/seguridad/matriz-acceso.md` con reglas comunes (una sola función decide; el canal no es un permiso; la confirmación del widget no prueba intención; identidad y ámbito desde el servidor; «no encontrada»), niveles de impacto, matriz de las Etapas 1 a 3 y matriz de la Etapa 4 (lectura por rol y escritura por herramienta y rol), cada fila con su prueba.
- **L6 (2026-11-21, T3 aprobada, literal):** «Sí, apruebo la matriz de acceso, sigue». PR A lista con T1–T3.
- **L7 (2026-11-21, T4 ciclo 1, `listar_tareas`):** usuario: «Mergeado, sigue con la rama B». PR #18 (merge `31207b0`); rama B `parte-02/contratos`. `src/mcp/contracts.ts` y `src/mcp/contracts.test.ts` (descripciones y comentarios en español, S9). RED con un esqueleto sin reglas: 6 fallos (estado y prioridad fuera de lista, tres identificadores de usuario, propietario en la salida, más de 100 tareas) y 3 aceptaciones en verde. GREEN: objetos estrictos; `tareaPublica` con los campos del modelo de datos del plan y sin propietario; filtros opcionales de estado y prioridad; salida con `tareas` (máximo 100 por respuesta, AM-22) y `total` (máximo 500). 9/9; suite 146/146; `lint` y `typecheck` limpios. Decisión propuesta al usuario: tope de 100 tareas por respuesta con el total aparte.
