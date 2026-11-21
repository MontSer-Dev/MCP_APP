hecho (L5) | `4b8e537` |hecho (L5) | `c32cfa1` |hecho (L5) | `4ae2b4a` |hecho (L5) | `b7ef6b4` |hecho (L5) | `dfcb883`, `296c966` |# Parte 3: Dominio y persistencia

Objetivo: las reglas de las tareas y su almacenamiento, con TDD estricto y sin dependencia de mcp-use; autorización centralizada que deniega por defecto; repositorio en memoria y en PostgreSQL con la misma batería de pruebas. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 3», anexos V3, V4 y V5), `docs/arquitectura.md`, `docs/amenazas.md`, `src/mcp/contracts.ts` y ADR-002.
Rama: `stacked-to-main` en tres PR: A `parte-03/dominio` (C1–C6), B (configuración, dependencias y C7–C10), C (C11–C13 y cobertura). Ejecutor de pruebas: Vitest. Paradas tras cada ciclo (D-2).
Estado: C1–C6 hechos en la rama A `parte-03/dominio` (L3–L5). Siguiente: PR A; después la configuración (CF) y C7 en la rama B.

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo y restricción (literal).** «Aquí nace el corazón del sistema: las reglas de las tareas y su almacenamiento, programados con TDD puro y sin ninguna dependencia de mcp-use.» Prompt: «Restricción: src/dominio y src/persistencia NO importan nada de mcp-use.» «Para CADA una: escribe la prueba, ejecútala y muéstrame que falla (rojo); escribe el código mínimo (verde); propón una refactorización si tiene sentido; detente.»
- **S2 — Pruebas que guiarán el desarrollo (literal).**
  1. «Crear una tarea válida la deja en estado pendiente, con id y fechas puestos por el sistema.»
  2. «Un título vacío, o de más de 120 caracteres, se rechaza.»
  3. «Una prioridad fuera de la lista cerrada se rechaza.»
  4. «Al llegar a 500 tareas, crear otra se rechaza.»
  5. «Listar devuelve solo las tareas del propietario, con los filtros aplicados.»
  6. «Prueba de abuso: Luis no puede leer, editar, completar ni borrar una tarea de Pepe; recibe "no encontrada".»
  7. «Prueba de abuso: un título con texto de inyección SQL se guarda literalmente y la tabla sigue intacta.»
  8. «Todas las pruebas del repositorio pasan contra memoria y contra PostgreSQL (en Docker).»
- **S3 — Controles de seguridad (literal).** «validación estricta con Zod (entradas malformadas), propietario obligatorio en cada consulta (acceso a datos ajenos), consultas parametrizadas (inyección SQL), límites de tamaño y número (denegación de servicio), identificadores generados por el servidor (identificadores predecibles o duplicados).»
- **S4 — Criterios de aceptación (literal).**
  - «Las ocho pruebas descritas existen y pasan.»
  - «Cobertura del dominio de al menos el 90 % de líneas.»
  - «Ningún fichero de src/dominio ni src/persistencia importa mcp-use.»
  - «Ninguna consulta SQL se construye concatenando texto.»
  - «Puedes explicar por qué se responde "no encontrada" y no "prohibida".»
  - «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte (al final de la sección).»
- **S5 — Refuerzo V4 (literal).** «Añadir tecnico_id UUID interno inmutable y relación protegida identidad ↔ alias. El alias TEC-0001 es fijo, único, generado por servidor y no reutilizable. Las tablas operativas referencian tecnico_id, no nombre ni alias.» «Crear motor de políticas separado de mcp-use que evalúa sujeto, acción, recurso, rol, jerarquía temporal, finalidad aprobada, nivel de detalle y contexto; política denegar-por-defecto y consultas filtradas en origen.» Aclaración V5: «En las Etapas 1 a 3 basta con el identificador interno de usuario resuelto desde emisor y subject, y la política "solo el propietario". El alias, el nombre visible, las asignaciones con fechas y el resto de la política se implementan en la Parte 10; el esquema de PostgreSQL reserva desde ahora esos campos para no migrar después.»
- **S6 — Refuerzo V3 (literal).** «Implementar autorización centralizada independiente de mcp-use, vinculada a sujeto, objeto, acción y alcance. Rechazar identificadores de usuario suministrados por cliente; aplicar la política antes de consultar o cambiar registros.» «Añadir límites de lote y frecuencia, idempotencia y garantías transaccionales de operaciones de escritura. Validar que los datos de tareas nunca puedan alterar reglas de autorización.» Criterio: «Tests demuestran ausencia de acceso cruzado y ausencia de efectos no autorizados aunque el texto de entrada contenga instrucciones.»
- **S7 — Requisitos V4.6 de la Parte 3 (V4.9: «ALIAS-001, ALIAS-004, POL-001, POL-005»).**
  - ALIAS-001: «Unicidad, irrepetibilidad y estabilidad» — «Crear 1.000 técnicos y cambiar equipo/estado en concurrencia» — «0 duplicados/reasignaciones; constraint BD» (partes 3/10; en la Parte 3 solo se prepara el esquema, V4.9).
  - ALIAS-004: «Tabla de correspondencias restringida» — «Intentar acceso con credencial operativa y token MCP» — «0 lecturas/escrituras indebidas» (partes 3/8).
  - POL-001: «Política centralizada y denegar defecto» — «Recorrer herramientas y recursos sin permiso» — «0 permisos implícitos» (partes 3/10).
  - POL-005: «Filtrado en persistencia» — «Inspección de consultas al repositorio» — «No cargar todas las filas para filtrar» (partes 3/10).
- **S8 — Decisiones de la Parte 2 que aplica esta parte.** Borrado lógico y auditado con permiso temporal (AM-11; el permiso se implementa con las herramientas en la Parte 5); tope de 100 tareas por respuesta en el contrato; capas y carpetas de `docs/arquitectura.md` (pruebas en `test/`; el dominio no importa mcp-use, PostgreSQL ni Zod); ADR-002 (`pg`, `node-pg-migrate`, migraciones SQL, rol de la aplicación solo con datos); idioma (S9 de la Parte 2): identificadores en inglés, comentarios y descripciones de pruebas en español.

## Tareas

Ruta: en línea (ciclos secuenciales; sin motivo para delegar escritura). Riesgo: C12 toca concurrencia (item 4) y los cambios de configuración tocan entorno y CI (item 5): llevan revisión de Gentle-AI.

| ID | Specs | Ciclo | Comprobación | Estado | Commit |
|----|-------|-------|--------------|--------|--------|
| C1 | S2.1, S3 | Crear tarea válida: pendiente, id UUID y fechas del sistema | Rojo visto, verde | hecho (L3) | `4d2c71c` |
| C2 | S2.2 | Título vacío o de más de 120 caracteres | Rojo visto, verde | hecho (L5) | `dfcb883`, `296c966` |
| C3 | S2.3 | Prioridad fuera de la lista | Rojo visto, verde | hecho (L5) | `b7ef6b4` |
| C4 | S2.4 | Límite de 500 tareas | Rojo visto, verde | hecho (L5) | `4ae2b4a` |
| C5 | S2.5 | Listar solo lo propio, con filtros y sin borradas | Rojo visto, verde | hecho (L5) | `c32cfa1` |
| C6 | S2.6, S6, S7 POL-001 | Abuso entre propietarios: «no encontrada»; `autorizar()` deniega por defecto; borrado lógico | Rojo visto, verde | hecho (L5) | `4b8e537` |
| C7 | S2.8, S3 | Interfaz del repositorio, PostgreSQL y batería común | Rojo visto, verde en memoria y PostgreSQL | pendiente | — |
| C8 | S2.7 | Inyección SQL guardada literal | Rojo visto, verde | pendiente | — |
| C9 | S7 POL-005 | Filtrado dentro de la consulta | Rojo visto, verde | pendiente | — |
| C10 | S5, S7 ALIAS-001, ALIAS-004 | Esquema reservado de la Etapa 4; identidad ilegible para el rol de la aplicación | Rojo visto, verde | pendiente | — |
| C11 | S6 | El texto no altera la autorización; idempotencia | Rojo visto, verde | pendiente | — |
| C12 | S6 | Límite de 500 en concurrencia (transacción) | Rojo visto, verde | pendiente | — |
| C13 | S4 | Dominio y persistencia sin mcp-use; SQL sin concatenar | Rojo visto, verde | pendiente | — |
| CF | S4, S7 | Configuración: variables de la base de datos al servicio `dev`, roles y esquemas en la CI, rol de migraciones separado | Revisión del usuario y pruebas | pendiente | — |

## Log

- **L1 (2026-11-21, petición original, literal):** «Mergeado, propón el plan de la Parte 3».
- **L2 (2026-11-21, plan aprobado, literal):** antes de proponer se comprobó: el servicio `dev` no recibe credenciales de la base de datos (están en `.env`, protegido); la CI solo crea el superusuario de PostgreSQL; `app_user` es dueño del esquema `app` (puede cambiar el esquema), contra el ADR-002. El usuario pidió el plan en español («muestrame el plan en español») porque se había mostrado en inglés. Aprobación: «si, apruebo el plan 3.», que incluye las dependencias `pg` 8.23.1, `@types/pg`, `node-pg-migrate` 9.0.0 y `@vitest/coverage-v8` (misma versión que Vitest), y los cambios de configuración de seguridad en `docker-compose.yml`, `ci.yml` y `01-roles.sh`. Orden: C7 (PostgreSQL) antes que la prueba de inyección SQL (C8), que necesita la base real. Rama A creada desde `main` `f30b7e3`.
- **L3 (2026-11-21, C1, crear tarea válida):** `test/domain/task-service.test.ts` (4 pruebas); `src/domain/task.ts` (entidad, prioridades y estados), `src/domain/task-repository.ts` (puerto), `src/domain/task-service.ts` (`createTaskService` con reloj y generador de id inyectables), `src/persistence/in-memory-task-repository.ts`. RED con esqueletos: 4 fallos. GREEN: la tarea se construye solo con los campos permitidos (título, descripción, prioridad, fecha límite); id con `randomUUID`, estado `pendiente`, fechas del reloj, propietario del llamante; lo que llegue de más se ignora (S3, «identificadores generados por el servidor»); prioridad `media` por defecto. 4/4; suite 196/196; `lint` y `typecheck` limpios. Refactorización: ninguna necesaria todavía.
- **L4 (2026-11-21, forma de trabajar, literal):** «Podemos hacer los ciclos sin preguntar. A no ser que dependa de algo que si exiga de mi?». **D-8:** sin paradas entre ciclos en la Parte 3; se para ante los cambios de configuración de seguridad (se muestra cada diff antes de aplicarlo), una decisión del usuario o algo fuera del plan, una vulnerabilidad o un problema que deba resolver, el final de cada PR y el criterio «Puedes explicar por qué se responde "no encontrada" y no "prohibida"».
- **L5 (2026-11-21, C2 a C6, PR A):**
  - **C2, título** (`dfcb883`, `296c966`): RED 4; GREEN con `src/domain/errors.ts` (`DomainError` con los códigos de los contratos) y `src/domain/task-rules.ts` (`validTitle`: recorta y exige 1 a 120). Incidente: la suite completa falló porque el barrido de datos sintéticos de la Parte 0 marcó como tarjeta el UUID de prueba `11111111-…` (falso positivo conocido, R3-002); el script de ayuda hizo el commit igual. Corregido: UUID de prueba con letras (`296c966`) y el script ya no hace commit si la suite falla.
  - **C3, prioridad y demás campos** (`b7ef6b4`): RED 6 (prioridad fuera de lista, descripción de 1001, cuatro fechas no válidas como `2026-02-30`); GREEN con `validPriority`, `validDescription` y `validDueDate` (fecha de calendario real); refactorización: `validNewTask` valida todo antes de construir la tarea.
  - **C4, límite de 500** (`4ae2b4a`): RED 1 (la regla); GREEN con `countActiveByOwner` en el puerto y en memoria; las borradas no cuentan; el límite es por propietario.
  - **C5, listar** (`c32cfa1`): RED 3; GREEN con `findActiveByOwner(ownerId, filtros, tope)` en el puerto (el filtro se aplica en el almacenamiento, base de POL-005); tope de 100 con total aparte; sin borradas.
  - **C6, abuso entre propietarios y POL-001** (`4b8e537`): RED 16. GREEN: puerto `TaskAuthorizer` en `src/domain/authorization.ts` y política `ownerOnlyPolicy` en `src/security/authorization.ts` (deniega por defecto acciones desconocidas y sujeto vacío; limita el ámbito al propio sujeto). El servicio consulta la política antes de tocar el repositorio y busca por id y propietario a la vez (`findActiveById`), así que una tarea ajena nunca se carga; ajena e inexistente dan el mismo error (`no_encontrada`, mismo mensaje); nuevas operaciones `getTask`, `setStatus`, `editTask` (mismas reglas que al crear; `null` vacía descripción o fecha) y `deleteTask` (borrado lógico con `deletedAt`); con una política que deniega todo, nada se crea ni se lista (`no_autorizado`). Error propio encontrado por las pruebas: `listTasks` no era `async` y lanzaba de forma síncrona al denegar; corregido.
  - Comprobaciones: 42 pruebas de dominio y seguridad; suite 234/234; `lint` y `typecheck` limpios; todos los commits pasaron los hooks.
- **L6 (2026-11-21, revisión de la PR A y C6b):** Gentle-AI `assess` con escalada del item 2 (autorización) → `high`; lentes riesgo y fiabilidad; consentimiento del usuario: «Revisar este cambio». Resultado `approved`, confirmado (`authority: burned`), con 4 avisos: R1-001 (`task-service.ts:60-63`, `save()` no comprobaba el resultado de `update`), R3-001 (`task-service.ts:74-86`, contar e insertar no es atómico: la carrera del límite, ya planificada como C12), R3-002 (`in-memory-task-repository.ts:14-17`, mismo problema que R1-001), R3-003 (`task-rules.ts:30-36`, `validPriority`; el informe no da detalle y no se encontró un fallo concreto). **C6b** (arreglo de R1-001 y R3-002 antes de entregar): RED con una prueba que simula borrar la tarea entre la búsqueda y el guardado: la tarea borrada resucitaba con `deletedAt` vacío. GREEN: `update` devuelve si se aplicó y solo se aplica sobre una tarea activa del mismo propietario; el servicio responde «no encontrada» si no se aplicó. En PostgreSQL será un `UPDATE … WHERE id AND propietario AND sin borrar` comprobando las filas afectadas (C7). Suite 235/235.
