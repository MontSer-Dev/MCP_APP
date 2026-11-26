# Datos personales en el informe mensual en Excel (Parte 13)

> **BORRADOR, no es asesoramiento jurídico.** Esto es material de trabajo preparado para la persona responsable del proyecto. Cada punto debe revisarlo quien tenga competencia legal (y el delegado de protección de datos, DPO, si lo hay) antes de usar datos reales.

**Origen (Plan V5, Parte 13, refuerzos V3 y V4):** «Informes multitécnico con alias, cliente, presupuesto, tarea, fechas y horas cuando el rol y finalidad lo permitan; [V5] se muestra el nombre visible junto al alias (D3); prohibidos nombre completo, subject del proveedor de identidad y claves.» Y: «el modelo solo recibe resumen autorizado.» Este documento valora los datos que salen en el archivo Excel y quién los recibe.

**Responsable: por asignar.** **Fecha de revisión: por asignar.** No se han inventado personas, cargos ni fechas. Hasta que la persona responsable lo revise y decida lo que figura en [Decisiones que quedan para el responsable](#decisiones-que-quedan-para-el-responsable), esta valoración está **sin aprobar**.

**Sin datos reales.** Hasta que se cumplan las obligaciones de `docs/privacidad/rgpd-parte-10.md` y se supere la Parte 9, solo se usan datos sintéticos. Los ejemplos son inventados (alias `TEC-0001`).

**Documentos relacionados:** `docs/informe-mensual.md`, `docs/privacidad/horas-parte-12.md`, `docs/privacidad/clasificacion-datos.md`, `docs/privacidad/politica-retencion.md`, `docs/privacidad/rgpd-parte-10.md`, `docs/identidad/arquitectura-alias.md`, `docs/amenazas.md` (AM-47 a AM-54), `docs/roles-y-permisos.md`.

## Qué datos salen en el archivo

El Excel (`informe-AAAA-MM.xlsx`) no se guarda en el servidor: se genera en memoria y se entrega. No hay tabla nueva ni migración en esta parte.

| Dato | De dónde sale | Dónde aparece | Observaciones |
| ---- | ------------- | ------------- | ------------- |
| Nombre visible y alias del técnico | `app.users` (`nombre_visible`) y el alias de la Parte 12 | Hoja Registro, columna «Técnico» (`Ana (TEC-0001)`) | D3. Sin nombre visible, solo el alias |
| Fecha, hora de inicio, hora de fin, día de fin | Sesiones de trabajo (Parte 12) | Hoja Registro | **Revelan cuándo trabaja una persona** (sensibilidad Alta en `clasificacion-datos.md`) |
| Cliente, subcliente, proyecto, presupuesto, bloque | Catálogos (Parte 11), por **nombre** | Hojas Registro y Resumen | Nombres de empresas. Pueden ser confidenciales |
| Duración real y horas imputadas | Calculadas por el servidor | Hojas Registro y Resumen | Valores, no fórmulas |
| Mes, ámbito y filtros usados | La petición | Hoja Resumen | El filtro por técnico lleva el **alias**, nunca un identificador |

**Lo que NO aparece nunca en el archivo:** nombre completo, `subject` del proveedor de identidad, `tecnico_id`, identificadores internos de sesión, tarea o catálogo, ni el título ni la descripción de las tareas. Prueba automática: `test/domain/monthly-report/report-scope-abuse.test.ts` («D3: nunca nombre completo, subject, tecnico_id ni ids internos», para todos los roles) y `test/mcp/download-report.test.ts` («muestra el nombre visible y el alias, y nunca el subject ni el tecnico_id»).

## D1, D2 y D3

- **D1 (campos autorizados).** Cada herramienta devuelve solo lo necesario. `generar_informe` devuelve al modelo siete valores (mes, ámbito, si hay detalle, sesiones y tres totales de horas). `descargar_informe` devuelve a la App el nombre, el tipo y el tamaño del archivo, más el archivo en `_meta`.
- **D2 (Dirección).** Sin motivo, Dirección recibe solo el **resumen**: el Registro va vacío (solo la cabecera) y sin técnicos ni alias. Con motivo, recibe el detalle y el motivo queda auditado por el servicio de horas (`detail-access`). Si la auditoría falla, no hay detalle (prueba automática en `test/domain/monthly-report/report-scope-abuse.test.ts`, bloque «dirección (V5 D2)»). **Esto cambia el texto del plan**, que decía «Administración y Dirección, el global»: manda la decisión V5 D2.
- **D3 (nombre visible).** El archivo muestra el nombre visible **junto al alias**, nunca el nombre completo ni el `subject`. Se lee solo la columna `nombre_visible` de `app.users` (`src/persistence/postgres-display-names.ts`).

## Quién recibe qué

| Destinatario | Qué recibe | Por qué canal |
| ------------ | ---------- | ------------- |
| **El modelo de IA** (proveedor externo) | Solo la **confirmación y los totales**: mes, ámbito, si hay detalle, número de sesiones, horas imputadas, horas reales y horas sin presupuesto | `content` y `structuredContent` de `generar_informe` |
| **La App (widget)** | Los totales y, al descargar, el archivo en base64 | `_meta` de `descargar_informe` |
| **El cliente (host)** | El archivo, para guardarlo | Petición `ui/download-file` del widget al host |
| **El disco de la persona** | El archivo `.xlsx`, **si el cliente acepta** la descarga y la persona confirma | Lo decide el cliente |
| **El servidor** | Nada se guarda: ni el archivo ni copias | Memoria del proceso, mientras dura la llamada |

El archivo **no pasa por el modelo**. Prueba automática: `test/mcp/download-report.test.ts` («el archivo va en _meta, nunca en content ni en structuredContent») y `test/mcp/generate-report.test.ts` («devuelve solo confirmación y totales, con un texto corto, sin filas ni nombres»).

**Límites de esta garantía.**

- «Solo App» (`visibility: "app"`) es una promesa del host, **no un control**. La protección real es que cada llamada vuelve a autorizar por identidad, scope y rol vigentes, y que ninguna herramienta visible para el modelo devuelve el archivo.
- El estado interno de `useCallTool` conserva el último resultado, con el archivo en base64, mientras la vista está abierta. El widget no lo muestra ni lo guarda.
- **NO COMPROBADO:** el comportamiento real de Claude Desktop u otro cliente (qué hace con el archivo, si lo registra o si lo manda a algún servicio). Una vez descargado, el archivo está **fuera del control de la aplicación**.

## Auditoría de cada generación y descarga

Cada llamada a `generar_informe` y a `descargar_informe` deja una fila en `app.audit_changes`, **antes** de devolver nada: si la auditoría falla, la herramienta falla y no se devuelven totales ni archivo («sin rastro no hay datos»). Código: `auditReport` en `src/mcp/tools/report-projection.ts`.

| Campo de la fila | Valor |
| ---------------- | ----- |
| Actor | Identificador interno de quien pide (nunca llega al modelo) |
| Acción | `consultar_detalle` |
| Recurso | tipo `consulta`, identificador `informe:AAAA-MM` |
| Motivo | Texto fijo: `Informe mensual: generar` o `Informe mensual: descargar` |
| `after` | `operacion` (generar o descargar), `mes`, `ambito`, `detalle`, `filtro_tecnico`, `filtro_cliente`, `filtro_bloque`, `sesiones`, `horas_imputadas` |

**Nunca** se guardan filas del informe, nombres ni el contenido del archivo. Un informe rechazado por la política no deja entrada de generación (la entrada se escribe solo cuando el informe se ha construido). Pruebas automáticas: `test/mcp/generate-report.test.ts` («deja una entrada con actor, mes, ámbito, filtros y totales, sin filas ni nombres», «si la auditoría falla, la herramienta falla…», «un informe rechazado por la política no deja entrada de generación») y `test/mcp/download-report.test.ts` («cada descarga deja su entrada, distinta de la de generar…», «si la auditoría falla, no se devuelve el archivo»).

**Limitaciones de esta auditoría.**

- Usa la acción `consultar_detalle` y el recurso `consulta` porque son los que **ya admite la base** (sin migración). Eso **mezcla «informe» con «consulta de detalle»** en la misma tabla: para distinguirlos hay que mirar el motivo y el campo `operacion`.
- Una acción propia, por ejemplo `exportar`, **exigiría una migración** del `CHECK` de `app.audit_changes` y la **aprobación del responsable**. No se ha hecho.
- Para Dirección con motivo, el servicio de horas añade **otra** entrada (recurso `consulta`) con el texto del motivo, como en `consultar_horas`.
- La auditoría registra quién pidió el informe y con qué filtros, pero **no puede saber** si la persona guardó el archivo, porque eso lo decide el cliente.
- **NO COMPROBADO** contra PostgreSQL real en la CI (ver más abajo).

## Qué controles existen

1. **Identidad solo del servidor.** Ninguna entrada admite propietario ni `tecnico_id`; el filtro por técnico es el alias (contrato estricto `informeEntrada`; `test/mcp/report-abuse.test.ts`, «entrada estricta»).
2. **Ámbito por rol decidido por la función de autorización** (`docs/roles-y-permisos.md`), el mismo que `consultar_horas`.
3. **Re-autorización en cada llamada**: no hay enlace ni token de descarga que reutilizar (`test/mcp/report-abuse.test.ts`: otra identidad y rol revocado).
4. **Sin copia en el servidor y sin caché compartida**: el archivo se genera en memoria.
5. **Neutralización de fórmulas** en todo texto (`docs/informe-mensual.md`): protege a quien abre el archivo.
6. **Límites de tamaño** (50 000 filas) y de frecuencia (las dos herramientas cuentan en los límites de escrituras).
7. **Datos sintéticos** en todas las pruebas.

## Lo que NO está resuelto

- **No hay umbral mínimo de técnicos** en los resúmenes (igual que en la Parte 12). Con equipos pequeños, un resumen por cliente puede apuntar a una persona (PRIV-003, AM-20).
- **El alias más el cliente más las fechas** en un archivo identifican a una persona en la práctica para quien conoce al equipo. Es el dato mínimo que pide el plan, no un fallo.
- **Los nombres de catálogo cambian el texto** de un informe de un mes cerrado si se renombran después (no las horas).
- **Una sesión se cuenta entera en el mes en que empezó**; puede diferir de `consultar_horas` si cruza el fin de mes.
- **D7 sigue vigente:** las horas son imputación a clientes y presupuestos, **no** registro de jornada ni evaluación de rendimiento. El Excel facilita copiar los datos fuera de la aplicación: **es una regla de uso, no un control técnico.**
- **NO COMPROBADO:** la prueba manual con Keycloak; la descarga real en un cliente; la apertura en Excel.
- **La CI usa una base vacía.** Las pruebas PostgreSQL de `display-names` (`test/persistence/postgres-display-names.integration.test.ts`) pasaron solo en la base del contenedor de desarrollo.

## Decisiones que quedan para el responsable

Ninguna está decidida. No se ha inventado ningún plazo ni umbral.

| Id | Decisión pendiente | Por qué importa |
| -- | ------------------ | --------------- |
| P13-1 | **Conservación del archivo en el equipo de quien lo descarga**: cuánto tiempo puede guardarse, dónde y quién lo borra | El plan V3 pide «conservación de copias locales». La aplicación no puede controlarlo: tendría que ser una norma de uso |
| P13-2 | **Plazo de conservación de las filas de auditoría** de generaciones y descargas | Entran en `app.audit_changes` junto a las demás, cuyo plazo sigue pendiente (H-2 de la Parte 12) |
| P13-3 | **Umbral mínimo de técnicos en los resúmenes** | Evitar que un resumen apunte a una sola persona |
| P13-4 | **Acción de auditoría propia «exportar»** (migración del `CHECK` de `app.audit_changes`) | Hoy el informe se mezcla con «consultar detalle» |
| P13-5 | **Revisión de la fila «Informes Excel y sus enlaces»** de `docs/privacidad/politica-retencion.md`: dice «el enlace caduca enseguida» y con la opción A no hay enlace | Coherencia de la política de retención. Esta parte no la ha modificado |
