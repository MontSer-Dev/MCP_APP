# RGPD, Parte 10: borradores de las obligaciones

> **BORRADOR, no es asesoramiento jurídico.** Esto es material de trabajo preparado para la persona responsable del proyecto. Cada punto debe revisarlo quien tenga competencia legal (y el delegado de protección de datos, DPO, si lo hay) antes de usarlo con datos reales.

**Origen (Plan V5, Parte 10, S7):** informar a los técnicos; registro de actividades y plazo de conservación; contratos de encargado con el proveedor de IA y el de alojamiento; valorar la evaluación de impacto (EIPD) con el DPO; datos reales solo tras superar la Parte 9. Criterio de aceptación: «Las obligaciones del RGPD tienen responsable y fecha.»

**Estado de este fichero.** Los borradores están escritos. **Ningún responsable ni fecha está asignado**: lo decide la persona responsable del proyecto. No se han inventado personas, cargos ni fechas. Hasta que cada obligación tenga responsable y fecha, el criterio de aceptación anterior **no se cumple**.

**Sin datos reales.** Hasta que se cumplan las obligaciones y se supere la Parte 9, solo se usan datos sintéticos.

**Documentos relacionados:** `docs/privacidad/registro-tratamientos.md`, `docs/privacidad/matriz-proveedores.md`, `docs/privacidad/evaluacion-eipd.md`, `docs/privacidad/politica-retencion.md`, `docs/privacidad/clasificacion-datos.md`, `docs/roles-y-permisos.md`.

## Resumen de obligaciones

| N.º | Obligación | Estado | Responsable | Fecha |
| --- | ---------- | ------ | ----------- | ----- |
| O-1 | Informar a los técnicos del tratamiento de sus horas | Borrador de texto (abajo) | Por asignar | Por asignar |
| O-2 | Entrada del registro de actividades de tratamiento | Borrador (abajo) | Por asignar | Por asignar |
| O-3 | Contrato de encargado con el proveedor de IA | Lista de comprobación (abajo) | Por asignar | Por asignar |
| O-4 | Contrato de encargado con el proveedor de alojamiento | Lista de comprobación (abajo) | Por asignar | Por asignar |
| O-5 | Valorar la EIPD con el DPO | Preguntas preparadas (abajo) | Por asignar | Por asignar |
| O-6 | Plazo de conservación de `app.audit_changes` | PROPUESTA (abajo) | Por asignar | Por asignar |
| O-7 | Datos reales solo tras superar la Parte 9 | Condición de salida | Por asignar | Por asignar |

## O-1. Informar a los técnicos

**Qué exige.** Antes de tratar sus horas, las personas afectadas deben recibir información clara sobre quién trata sus datos, para qué, con qué base, quién los ve y durante cuánto tiempo. La redacción definitiva y la base jurídica las valida quien tenga competencia legal.

**Texto de ejemplo (para adaptar):**

> **Qué datos tratamos.** Las tareas que creas y el tiempo que imputas a clientes, presupuestos y proyectos. Tu identificación en la aplicación es un alias (por ejemplo, TEC-0001). El asistente de inteligencia artificial solo recibe el alias, nunca tu nombre.
>
> **Para qué.** Para imputar horas a clientes y poder facturarlas. No se usan para controlar tu jornada ni para evaluar tu rendimiento.
>
> **Quién puede verlas.** Tú ves lo tuyo. Tu responsable ve las horas de las fechas en que estuviste a su cargo. Administración ve todo y cierra el mes. Dirección ve resúmenes; si necesita ver el detalle de una persona, tiene que indicar el motivo y esa consulta queda registrada. Solo tú puedes crear o corregir tus horas.
>
> **Qué queda registrado.** Cada corrección, borrado y cierre de mes guarda qué valía antes, qué vale ahora, quién lo hizo y cuándo.
>
> **Cuánto tiempo.** [plazo, a rellenar cuando se fije; ver O-6]
>
> **Tus derechos y contacto.** [datos de contacto del responsable del tratamiento y del DPO, si lo hay: por rellenar. No se incluyen aquí.]

**Antes de publicarlo, comprobar** que lo que dice es cierto en la aplicación del momento. Por ejemplo, hoy no existen aún las horas ni los informes (Partes 11 y 12): el texto no debe prometer lo que no está.

- Responsable: por asignar.
- Fecha: por asignar.

## O-2. Entrada del registro de actividades de tratamiento

**Qué hacer.** Completar o revisar la entrada **T-2** (registro de horas) y la **T-4** (auditoría) de `docs/privacidad/registro-tratamientos.md` con lo decidido en esta parte. Propuesta de contenido para la parte nueva (auditoría de cambios), a validar:

| Campo | Propuesta |
| ----- | --------- |
| Tratamiento | Auditoría de cambios de tareas, horas y periodos (`app.audit_changes`) |
| Finalidad | Trazabilidad de correcciones, borrados, cierres y reaperturas de mes, y de las consultas de detalle de Dirección con su motivo |
| Interesados | Técnicos, responsables, Administración y Dirección |
| Categorías de datos | Identificador interno de la persona, acción, recurso, valor anterior y nuevo (campos de la tarea), motivo declarado por Dirección y fecha. Sin tokens ni nombres |
| Base jurídica | A validar con quien tenga competencia legal (el plan solo propone interés legítimo en la seguridad para la auditoría; no se da por válida) |
| Destinatarios | Administración y quien administre el sistema; nadie recibe estos registros a través del chat |
| Subencargados | Los del proveedor de alojamiento (O-4) |
| Plazo de conservación | Ver O-6 (PROPUESTA) |

Qué dice el código: los campos de la tabla están en `migrations/app/006-roles-hierarchy-periods-audit.sql` y la tabla es de solo inserción.

- Responsable: por asignar.
- Fecha: por asignar.

## O-3. Contrato de encargado con el proveedor de IA

El proveedor de IA recibe todo lo que el servidor devuelve al modelo (campos permitidos de las tareas y, en las Partes 11 y 12, alias, catálogos y horas dentro del ámbito del rol). Proveedor según `docs/privacidad/matriz-proveedores.md`; **región, subencargados, contrato y retención siguen sin verificar** allí.

**Lista de comprobación:**

- [ ] ¿Está el servicio contratado en un plan con acuerdo de tratamiento de datos (DPA) firmado y aplicable a este uso?
- [ ] ¿Qué datos se retienen en el proveedor, cuánto tiempo y se pueden borrar?
- [ ] ¿Se usan los datos para entrenar modelos? ¿Se puede excluir?
- [ ] Región o regiones de procesamiento y, si hay transferencia internacional, mecanismo que la ampara.
- [ ] Lista de subencargados y cómo se avisa de cambios.
- [ ] Medidas de seguridad y notificación de brechas (plazos).
- [ ] Qué ve el proveedor exactamente: confirmar con la matriz de finalidad de `docs/amenazas.md` que solo recibe el alias y los campos autorizados.
- [ ] Si se usa un segundo asistente de IA (la matriz lo prevé solo si se adopta), repetir la lista para él.

- Responsable: por asignar.
- Fecha: por asignar.

## O-4. Contrato de encargado con el proveedor de alojamiento

La producción local no usa proveedor externo (`docs/privacidad/matriz-proveedores.md`). Esta obligación se activa cuando se decida un servidor remoto, y siempre antes de usar datos reales fuera del equipo de la persona responsable.

**Lista de comprobación:**

- [ ] ¿Hay DPA firmado con el proveedor de alojamiento?
- [ ] Región de los servidores y de las copias de seguridad.
- [ ] Subencargados y aviso de cambios.
- [ ] Cifrado en tránsito y en reposo, y quién custodia las claves (las copias ya se cifran con clave pública; la clave privada vive fuera del equipo).
- [ ] Acceso del proveedor a los datos y registro de esos accesos.
- [ ] Qué ocurre con los datos y las copias al terminar el contrato (devolución y borrado).
- [ ] Notificación de brechas (plazos).
- [ ] Retención de los registros de los contenedores (la matriz la deja «a definir en la Parte 10»).

- Responsable: por asignar.
- Fecha: por asignar.

## O-5. Evaluación de impacto (EIPD): cuándo hace falta y qué preguntar al DPO

El cribado inicial está en `docs/privacidad/evaluacion-eipd.md`. Esta parte añade factores nuevos que hay que revisar con el DPO (o con quien tenga competencia legal si no hay DPO).

**Qué cambia con la Parte 10:** hay roles que ven el trabajo de otras personas (responsable sobre su equipo, Administración sobre todos, Dirección con motivo); hay una auditoría con valores anteriores y nuevos; las horas pueden revelar el ritmo de trabajo de una persona.

**Cuándo suele hacer falta una EIPD** (a confirmar con el DPO): cuando el tratamiento pueda suponer un alto riesgo para las personas, por ejemplo por un seguimiento sistemático del trabajo de empleados, o por combinar datos de forma que permita deducir información sobre una persona concreta. En este proyecto la finalidad declarada es imputar horas a clientes, no vigilar; pero la decisión de si hace falta la EIPD no la toma el desarrollo, la toma quien tenga competencia legal.

**Preguntas para el DPO:**

1. ¿Hace falta una EIPD dado que los responsables ven las horas de sus técnicos y Dirección puede pedir el detalle con motivo?
2. ¿El motivo que escribe Dirección (texto libre de hasta 500 caracteres) es suficiente como justificación, o debe elegirse de una lista?
3. ¿Qué base jurídica corresponde al tratamiento de las horas y a la auditoría?
4. ¿Hay que consultar o informar a los representantes de los trabajadores?
5. ¿Qué plazo de conservación es adecuado para las horas y para la auditoría (O-6)?
6. ¿Basta con el alias para considerar seudonimizado lo que recibe el proveedor de IA, sabiendo que las fechas y catálogos podrían reidentificar (PRIV-003, AM-20)?
7. ¿Cómo se atienden los derechos de acceso y supresión sobre una auditoría de solo inserción?

- Responsable: por asignar.
- Fecha: por asignar.

## O-6. Plazo de conservación de `app.audit_changes`

> **PROPUESTA. No es un plazo legal ni está aprobada.** No se fija ningún plazo hasta validarlo con quien tenga competencia legal (igual que en `docs/privacidad/politica-retencion.md`).

**Propuesta de trabajo:** conservar cada fila durante el mismo plazo que las horas y los cierres que audita (el que exijan las obligaciones de facturación, aún por validar en la política de retención), y no menos de un ciclo completo de revisión de los cierres de mes. Al vencer: borrado de la fila, o sustitución por un registro sin valores anteriores ni nuevos si hubiera que conservar el hecho.

**Motivo:** la auditoría existe para poder explicar un cambio sobre datos facturados; no tiene sentido guardarla más tiempo que esos datos, ni menos del que haga falta para explicarlos.

**Decisión sobre el contenido de la auditoría (2026-11-26, persona responsable del proyecto: «A»).** Se mantienen los valores anterior y nuevo tal como pide el plan, **incluido el texto de título y descripción** de las tareas, y se añadirá una purga por fecha. Se descartaron por ahora la alternativa B (no guardar el texto libre, solo que cambió) y la C (guardar solo una huella del texto). Esto implica: (1) el texto libre de una tarea queda copiado en una tabla que no se puede editar, hasta que se purgue; (2) el aviso a los técnicos (O-1) debe decir que el texto de título y descripción se conserva en el registro de cambios y recordar la regla de no incluir datos personales de terceros (D1); (3) si el DPO o el asesor legal pide no copiar texto libre, se cambia a la B o la C y no se tira el resto del trabajo.

**Estado técnico (actualizado el 2026-11-26).** La tabla es de solo inserción: sus disparadores impiden `UPDATE`, `DELETE` y `TRUNCATE` para cualquier rol (`migrations/app/006-roles-hierarchy-periods-audit.sql`). Con la decisión anterior se añadió la **purga por fecha de corte** (`migrations/app/008-purge-audit-changes.sql`, método `purgeBefore` de `PostgresAuditChanges`), igual que la de `app.audit_events`: borra lo anterior a una fecha en el pasado y dice cuántas filas ha borrado. Solo la puede ejecutar el dueño del esquema (el rol de la aplicación no tiene `DELETE` ni `EXECUTE`), y el trigger sigue impidiendo cualquier borrado a mano (`test/persistence/postgres-audit-changes.integration.test.ts`, bloque «purga por fecha de corte»). **Sigue pendiente:** (1) fijar el plazo de conservación, que la función no decide; (2) decidir quién y cuándo ejecuta la purga (hoy no hay ninguna tarea programada ni herramienta que la llame); (3) cómo atender una petición de supresión de una persona concreta, porque la purga es por fecha y no por persona (pregunta 7 de O-5).

**Pendiente:** actualizar la fila «Registros de auditoría» de `docs/privacidad/politica-retencion.md` cuando se fije el plazo.

- Responsable: por asignar.
- Fecha: por asignar.

## O-7. Datos reales solo tras superar la Parte 9

Condición de salida, no tarea de desarrollo: no se cargan datos reales (de técnicos, clientes ni horas) hasta que:

- la Parte 9 esté superada;
- O-1 a O-6 tengan responsable y fecha, y estén cumplidas las que lo exijan antes de empezar;
- se haya comprobado el rol con un token real de Keycloak (comprobado a mano en desarrollo el 2026-11-26; falta el realm de producción local, ver `docs/roles-y-permisos.md`).

- Responsable: por asignar.
- Fecha: por asignar.
