# Clasificación de datos

**Origen (Plan V5, Parte 0, Refuerzo V4):** «Crear […] docs/privacidad/clasificacion-datos.md».

**Estado:** borrador de la Parte 2 (T7). Se completa y aprueba en la Parte 10, antes de usar datos reales. Las bases jurídicas y los plazos son propuestas a validar con quien tenga competencia legal.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

**Reglas de CLAUDE.md que esta clasificación debe reflejar:** devolver al modelo solo los campos autorizados para cada herramienta (D1); en el chat solo circula el alias del técnico (TEC-0001) y el `tecnico_id` se queda en el servidor (D5); nunca nombres de técnicos, `tecnico_id`, `subject` ni tokens; la descripción de una tarea no debe contener datos personales de terceros.

**Recordatorio de la Parte 1 (H9):** el modelo y el host ven todo lo que el servidor devuelve, en cualquier canal. «Llega al modelo: no» significa «el servidor no lo devuelve».

## Etapas 1 a 3 (datos sintéticos)

| Dato o campo | Categoría | Sensibilidad | Dónde se guarda | Quién lo ve (rol) | ¿Llega al modelo? | Retención | Base jurídica (a validar) |
| ------------ | --------- | ------------ | --------------- | ----------------- | ----------------- | --------- | ------------------------- |
| Título, descripción, prioridad, estado, fecha límite | Contenido de trabajo | Baja (sintético) | PostgreSQL, tabla de tareas | El propietario | Sí, solo las propias | Ver `politica-retencion.md` | No aplica: datos ficticios |
| `id` de tarea | Técnico | Baja | PostgreSQL | El propietario | Sí | Igual que la tarea | No aplica |
| `propietario` | Identificador interno | Media | PostgreSQL | Solo el servidor | No | Igual que la tarea | No aplica |
| `creada_en`, `actualizada_en` | Técnico | Baja | PostgreSQL | El propietario | Sí | Igual que la tarea | No aplica |
| Token de acceso, `subject`, emisor | Identidad | Alta | Nunca se guardan (D5); `subject` y emisor solo en el almacén de identidad desde la Etapa 4 | Solo el servidor durante la petición | Nunca | No se conservan | No aplica |
| Registros de auditoría | Trazabilidad | Media | PostgreSQL (Parte 6) | Administración | No | Ver `politica-retencion.md` | No aplica en las Etapas 1 a 3 |

## Etapa 4 (datos reales tras las puertas del Anexo V4.8)

| Dato o campo | Categoría | Sensibilidad | Dónde se guarda | Quién lo ve (rol) | ¿Llega al modelo? | Retención | Base jurídica (a validar) |
| ------------ | --------- | ------------ | --------------- | ----------------- | ----------------- | --------- | ------------------------- |
| `tecnico_id` | Identificador interno | Media | PostgreSQL | Solo el servidor | Nunca | Mientras exista la persona usuaria y su histórico | Propuesta: ejecución de la relación laboral o interés legítimo; a validar |
| Alias (TEC-0001) | Seudónimo | Media | PostgreSQL | Según la matriz de acceso | Sí, dentro del ámbito del rol (D1) | No se reutiliza nunca | Igual que `tecnico_id` |
| Nombre completo | Personal | Alta | PostgreSQL, acceso restringido | Administración | Nunca | Mientras dure la relación; histórico según plazos a validar | Igual que `tecnico_id` |
| Nombre visible («María G.») | Personal | Media | PostgreSQL | Excel descargado (D3) | Nunca | Igual que el nombre completo | Igual que `tecnico_id` |
| Emisor y `subject` | Identidad | Alta | Almacén de identidad (rol propio, D6) | Solo el servicio de identidad | Nunca | Mientras la cuenta esté activa | Igual que `tecnico_id` |
| Rol y asignaciones (responsable, desde, hasta) | Organizativo | Media | PostgreSQL | Administración; el propio interesado | No | Igual que el histórico de horas | Igual que `tecnico_id` |
| Cliente, subcliente, proyecto, presupuesto, bloque | Negocio | Media; puede incluir datos personales si el cliente es una persona física | PostgreSQL | Todos los roles, según la matriz | Sí, dentro del ámbito (D1) | Según obligaciones de facturación (a validar) | Propuesta: ejecución de contratos con clientes; a validar |
| Descripción de la tarea | Contenido de trabajo | Media; **no debe incluir datos de terceros** (el widget lo recuerda, D1) | PostgreSQL | El técnico y quien tenga ámbito | Sí, dentro del ámbito | Igual que las horas | Igual que las horas |
| Sesiones de tiempo (inicio, fin, horas imputadas) | Laboral | **Alta**: revelan cuándo trabaja una persona | PostgreSQL | Según la matriz; Dirección en agregado salvo motivo (D2) | Agregado o detalle con alias, según rol (D1, D2) | Según obligaciones de facturación (a validar) | Propuesta: imputación de horas a clientes (D7); **no** control de jornada ni evaluación del rendimiento; a validar |
| Motivo de Dirección para ver detalle | Auditoría | Media | PostgreSQL | Administración, auditoría | No | Igual que la auditoría | Igual que las horas |
| Informe Excel | Agregado con nombre visible y alias | Alta | Se genera al pedirlo; no se guarda en el servidor salvo para el enlace de un solo uso | Según el ámbito del rol | Solo totales (D3) | El enlace caduca (Parte 13) | Igual que las horas |

## Evaluación de reidentificación (PRIV-003)

**Requisito V4.6:** «Detección de reidentificación» — «Combinar alias con fechas y catálogos» — «Riesgo evaluado y medidas documentadas». Relacionado con AM-20 (reconstrucción por consultas diferenciales).

**Riesgo.** El alias es un seudónimo, no un anonimato. Combinándolo con otros datos se puede deducir quién es:

- un cliente atendido por un solo técnico;
- un bloque que solo existe en un departamento pequeño;
- los días de vacaciones o las horas de entrada;
- las fechas de una asignación técnico-responsable.

Quien conozca al equipo puede pasar de TEC-0007 a una persona concreta. Además, restando consultas agregadas (AM-20) se puede aislar el detalle de una persona sin la auditoría que exige D2.

**Medidas (propuestas para las Partes 10 a 13):**

1. **Alias fijo, no reutilizable y sin relación con el nombre** (ALIAS-001; `docs/identidad/arquitectura-alias.md`).
2. **El modelo nunca recibe nombre completo ni nombre visible** (D3, D5), solo alias dentro del ámbito del rol.
3. **Resúmenes de Dirección con umbral mínimo:** no se muestra un agregado que corresponda a menos de un número mínimo de técnicos (propuesta: 3). Si no llega, se agrupa en «otros» o se pide el motivo para ver el detalle (D2), que queda auditado.
4. **Filtros aplicados en la consulta y registrados** para Dirección, de modo que una serie de consultas diferenciales quede trazada.
5. **Recordatorio en el widget:** la descripción no debe contener datos de terceros (D1).

**Riesgo residual (pendiente de aceptación en la Parte 10):** dentro de un equipo pequeño, un responsable con acceso legítimo puede reconocer a sus propios técnicos por sus patrones. Es inherente al uso autorizado y se cubre con la finalidad limitada (D7) y la auditoría.
