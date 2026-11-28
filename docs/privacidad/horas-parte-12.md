# Datos personales en sesiones y horas (Parte 12)

> **BORRADOR, no es asesoramiento jurídico.** Esto es material de trabajo preparado para la persona responsable del proyecto. Cada punto debe revisarlo quien tenga competencia legal (y el delegado de protección de datos, DPO, si lo hay) antes de usar datos reales.

**Origen (Plan V5, Parte 12, refuerzo V3):** «consultar_horas devuelve al modelo los campos autorizados de D1 dentro del ámbito del rol; a Dirección, resúmenes salvo que indique el motivo (D2). Nunca nombres, tecnico_id ni subject.» Este documento valora los datos nuevos que guardan y devuelven las sesiones de trabajo, los cronómetros y las horas.

**Responsable: por asignar.** **Fecha de revisión: por asignar.** No se han inventado personas, cargos ni fechas. Hasta que la persona responsable lo revise y decida lo que figura en [Decisiones que quedan para el responsable](#decisiones-que-quedan-para-el-responsable), esta valoración está **sin aprobar**.

**Sin datos reales.** Hasta que se cumplan las obligaciones de `docs/privacidad/rgpd-parte-10.md` y se supere la Parte 9, solo se usan datos sintéticos. Los ejemplos de este documento y de `docs/horas-y-reparto.md` son inventados (alias `TEC-0001`, tareas P, Q y R).

**Documentos relacionados:** `docs/horas-y-reparto.md`, `docs/privacidad/clasificacion-datos.md`, `docs/privacidad/politica-retencion.md`, `docs/privacidad/rgpd-parte-10.md`, `docs/privacidad/catalogos-parte-11.md`, `docs/identidad/arquitectura-alias.md`, `docs/amenazas.md` (AM-38 a AM-45), `docs/roles-y-permisos.md`.

## Qué datos nuevos se guardan

Una sola tabla nueva, `app.work_sessions` (migración 010, `migrations/app/010-work-sessions.sql`). La migración también añade a las tareas los vínculos con cliente, subcliente, presupuesto, proyecto y bloque (identificadores del catálogo).

| Dato | Dónde vive | Qué contiene | Quién lo ve | ¿Llega al modelo o a la App? |
| ---- | ---------- | ------------ | ----------- | ---------------------------- |
| Sesión: tarea, propietario, inicio, fin | `app.work_sessions` (`task_id`, `owner_id`, `started_at`, `ended_at`) | Cuándo trabajó una persona en una tarea concreta, en UTC | Según el ámbito del rol (ver abajo) | Inicio y fin sí (de la sesión propia, en `iniciar_tarea`, `parar_tarea` y `corregir_sesion`). El propietario **no** |
| Fechas de creación, modificación y anulación | `created_at`, `updated_at`, `deleted_at` | Técnicas | Solo el servidor | No (`src/mcp/tools/session-projection.ts` no las devuelve) |
| Horas imputadas y reales (calculadas) | No se guardan: se calculan al consultar | Horas por técnico (alias), tarea, cliente, proyecto, bloque y presupuesto | Según el ámbito del rol | Sí, solo campos autorizados (D1) |
| Auditoría de correcciones y anulaciones | `app.audit_changes`, recurso `sesion` | Actor (identificador interno), acción, **instantes anterior y nuevo**, y en una anulación la tarea y los instantes anteriores | Quien consulte la auditoría (no hay herramienta; el modelo no la ve) | No |
| Auditoría de herramientas | `app.audit_events` (Parte 6) | Actor, acción, herramienta, **recurso (identificador de sesión o de tarea)**, resultado | Quien consulte la auditoría | No |
| Motivo de Dirección | `app.audit_changes`, recurso `consulta` | El texto que escribe Dirección para ver el detalle por técnico | Administración y auditoría | No |
| Copias de seguridad | Copias de la base (Parte 8) | Todo lo anterior, también lo anulado de forma lógica | Quien administre las copias | No |

**Sensibilidad.** La clasificación vigente ya trata las sesiones de tiempo como **Alta: revelan cuándo trabaja una persona** (`docs/privacidad/clasificacion-datos.md`). Esta parte no la cambia.

## Qué ve el modelo y la App (D1)

La regla de CLAUDE.md: al modelo solo se le devuelven los campos autorizados de cada herramienta y, del técnico, solo el alias (`TEC-0001`, D5).

| Herramienta | Qué devuelve | Qué nunca devuelve |
| ----------- | ------------ | ------------------ |
| `iniciar_tarea`, `parar_tarea`, `corregir_sesion` | `id` de la sesión, `tarea_id`, `inicio`, `fin`, `en_marcha` y `revisar` | Propietario, nombres, fechas internas |
| `anular_sesion` | `anulada` y el `sesion_id` | Todo lo demás |
| `consultar_horas` | Filas con alias, `tarea_id`, identificadores de cliente, subcliente, proyecto, bloque y presupuesto, horas imputadas y horas reales; o un resumen por cliente. **Desde 2026-11-27 (D1):** también el **título** de la tarea y los **nombres** de cliente, subcliente, proyecto y bloque y el número de presupuesto, saneados y marcados como dato (AM-55) | Nombres de técnico, `tecnico_id`, `subject` y la descripción de las tareas (el título sí sale desde 2026-11-27, ver AM-55) |
| `mi_trabajo` | Cronómetros (con **título** de la tarea y hora de inicio), tareas abiertas **propias** (título e identificador de cliente) y total de hoy | Nada de otras personas |
| `mi_equipo` | Totales de la semana por **alias** y por cliente (con el **nombre** del cliente desde 2026-11-27), horas sin presupuesto y avisos de más de 10 h con alias y el **título** de la tarea (saneado, AM-55) | Nombres, `tecnico_id`, `subject` |

Lo fijan las salidas estrictas (`src/mcp/session-contracts.ts`, `src/mcp/hours-contracts.ts`) y las pruebas automáticas: `test/mcp/hours-abuse.test.ts` («el rol %s: ninguna herramienta filtra identificadores internos»; «ninguna salida contiene identificadores internos de técnicos, títulos ni descripciones» en `test/domain/hours/hours-abuse.test.ts`), `test/mcp/start-task.test.ts` («no revela el identificador interno ni el título en ninguna salida») y `test/mcp/correct-session.test.ts` («no revela el identificador interno del propietario»).

**Alias sin resolver.** Si un técnico no tiene alias en `app.users`, aparece como `TEC-????` en lugar de su identificador (`src/domain/hours/hours-service.ts`). El servicio de alias solo lee el alias, nunca el nombre ni el rol (`src/persistence/postgres-alias-directory.ts`).

**Los títulos de tareas sí llegan al modelo** en `mi_trabajo` (los de las tareas propias). Son texto escrito por usuarios: se tratan como **datos no fiables**, delimitados en el texto para el modelo (`asData` en `src/mcp/untrusted-text.ts`) y escapados en el widget. Lo comprueba `test/mcp/hours-abuse.test.ts` («una instrucción en un título no cambia el ámbito, los cronómetros ni el total, y va delimitada»).

## Dirección y el motivo auditado (D2)

- **Sin motivo,** Dirección solo recibe **resúmenes**: horas por cliente, horas sin presupuesto y total, sin filas por técnico ni alias (`test/domain/hours/hours-abuse.test.ts`, «sin motivo no recibe filas por técnico ni alias»). `mi_equipo` se le deniega.
- **Con motivo,** recibe el detalle con alias, y la consulta queda **auditada con el motivo** (`detail-access`, recurso `consulta` en `app.audit_changes`). Si la auditoría falla, no hay detalle (`test/domain/hours/hours-abuse.test.ts`: «si la auditoría falla, no hay detalle»). El motivo no puede pasar de 500 caracteres.
- **No hay un umbral mínimo de técnicos** en los resúmenes (la clasificación de datos lo proponía; **no está implementado**). Con equipos pequeños, un resumen por cliente puede apuntar a una persona (PRIV-003, AM-20).

## Lo que NO se reutiliza (D7)

Las horas son **imputación a clientes y presupuestos**. No se usan, ni deben usarse:

- como **registro de jornada** (control de entradas, salidas o puntualidad),
- como **evaluación de rendimiento** o comparación entre personas,
- para ningún otro fin distinto de imputar tiempo a clientes.

El código no tiene ninguna función que compare técnicos por productividad ni que calcule jornadas. Eso no impide que alguien reutilice los datos fuera de la aplicación: **es una regla de uso, no un control técnico.** Los avisos de «más de 10 horas» existen para detectar **cronómetros olvidados**, no para vigilar jornadas.

## Aviso sobre la descripción de las tareas (D1)

La descripción y el título de una tarea son texto libre. **No deben contener datos personales de terceros.** El widget «Mi trabajo» lo recuerda al crear una tarea nueva (prueba automática: `test/views/mi-trabajo/new-task.test.tsx`, «se abre con un botón y recuerda que la descripción no lleva datos de terceros (D1)»). Que se muestre en un cliente real **no está comprobado**.

## Cambios de la segunda ronda (2026-11-26)

- **Cierre de mes.** Al cerrar un mes se cierran las sesiones abiertas que empezaron en él (fin = el menor entre el cierre y las 00:00 de Madrid del día 1 siguiente), con una fila de auditoría por sesión (acción `corregir`, recurso `sesion`, marca `cierreDeMes`) en la misma transacción. No añade datos personales nuevos; sí añade filas a `app.audit_changes`, que entran en el plazo de conservación pendiente H-2. Detalle en `docs/horas-y-reparto.md`. No existe aún la herramienta MCP de cerrar mes.
- **Tope de 7 días** al corregir una sesión: tope de seguridad elegido por el orquestador, no una regla del plan.

## Qué controles existen

1. **Identidad solo del servidor.** El propietario de una sesión sale del contexto autenticado; ninguna entrada admite propietario, alias o `tecnico_id` (contratos estrictos y `test/mcp/hours-abuse.test.ts`, «un técnico solo ve su alias aunque pida un motivo o todo el intervalo»).
2. **Ámbito por rol decidido por la función de autorización** (`docs/roles-y-permisos.md`): técnico lo suyo, responsable su equipo en las fechas a su cargo, Administración todo, Dirección resúmenes.
3. **Filtrado en la consulta,** no después de cargar: toda lectura de sesiones lleva `owner_id` y `deleted_at IS NULL` (`src/persistence/postgres-session-repository.ts`).
4. **Borrado lógico** de sesiones anuladas, con auditoría del valor anterior.
5. **Datos sintéticos** en todas las pruebas.

## Lo que NO está resuelto

- **PENDIENTE: plazo de conservación de las sesiones.** No está decidido. La política de retención propone «el que exijan las obligaciones de facturación» sin fijar plazo. Tampoco hay tarea de borrado o anonimización.
- **PENDIENTE: plazo de conservación de la auditoría** (`app.audit_changes` y `app.audit_events`), incluidos los instantes anteriores y nuevos de las correcciones. La auditoría es de solo inserción y, mientras no se defina, solo se purga por la fecha de corte de la migración 008.
- **PENDIENTE: supresión.** Una sesión anulada sigue en la base y en las copias. No se ha definido cómo atender una petición de supresión de las horas de una persona.
- **Reidentificación.** Un alias unido a un cliente poco habitual y a fechas puede identificar a un técnico (PRIV-003, AM-20). El umbral mínimo de técnicos en resúmenes no está implementado.
- **Los identificadores de cliente, proyecto y presupuesto llegan al modelo** en `consultar_horas`. Los **nombres** de cliente llegan con `buscar_clientes` (`docs/privacidad/catalogos-parte-11.md`, C-1).
- **No comprobado:** los widgets en un cliente real (Claude Desktop), el build de las vistas, la prueba manual con el Keycloak de desarrollo, el comportamiento con un alias real de `app.users` en producción local, y la medida real de rendimiento.
- **Todo está probado con datos sintéticos.** Las pruebas automáticas no sustituyen a la revisión jurídica.

## Decisiones que quedan para el responsable

No se han asignado responsables ni fechas.

| N.º | Decisión | Propuesta del borrador (a validar) | Responsable | Fecha |
| --- | -------- | ---------------------------------- | ----------- | ----- |
| H-1 | Plazo de conservación de las sesiones de trabajo | Alinear con las obligaciones de facturación; anonimizar el propietario al vencer | Por asignar | Por asignar |
| H-2 | Plazo de conservación de la auditoría de sesiones y de las consultas de Dirección | Alinear con O-6 de `rgpd-parte-10.md` | Por asignar | Por asignar |
| H-3 | ¿Umbral mínimo de técnicos en los resúmenes de Dirección? | Implementarlo antes de datos reales (propuesta de 3 en `clasificacion-datos.md`) | Por asignar | Por asignar |
| H-4 | Cómo atender una petición de supresión de las horas de una persona | Definir un procedimiento y su efecto en la auditoría y las copias | Por asignar | Por asignar |
| H-5 | Aviso explícito a las personas de que las horas no son registro de jornada ni evaluación (D7) | Incluirlo en la información al personal y en el widget | Por asignar | Por asignar |
| H-6 | ¿Debe `anular_sesion` exigir un permiso de un solo uso como `borrar_tarea`? | Valorarlo: hoy no lo exige | Por asignar | Por asignar |

> **Nota (2026-11-26):** H-6 está **resuelta** por decisión del responsable (hallazgo B4): `anular_sesion` pide ahora el permiso de un solo uso, en dos pasos, ligado a persona, recurso (`sesion`) y sesión de Keycloak, y caduca a los 2 minutos (`test/mcp/cancel-session.test.ts`, prueba automática). **No comprobado:** ningún widget llama todavía a `anular_sesion` ni a `corregir_sesion`; no hay pantalla de confirmación ni prueba manual. La fila H-6 se deja como estaba.
| H-7 | Actualizar el registro de actividades de tratamiento y la clasificación de datos con esta valoración | Sí, antes de datos reales | Por asignar | Por asignar |

Mientras esas decisiones no estén tomadas, **no se usan datos reales de horas**.
