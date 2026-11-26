# Horas, cronómetros y reparto del tiempo (Parte 12)

Explicación para quien está aprendiendo cómo se calculan las horas. Describe lo que **ya está construido** en el código; cada afirmación cita el fichero o la prueba que la fija. Lo que no se ha ejecutado de verdad está en [Lo que NO está comprobado](#lo-que-no-está-comprobado).

**Fuente de verdad:** `docs/plan/Plan_MCP_App_V5.md`, sección «Parte 12». **Registro de la parte:** `odd/tasks/parte-12-cronometros.md`.

## Qué es una sesión

Una **sesión** es un tramo de tiempo en el que un técnico trabaja en una tarea: tiene una hora de inicio y, cuando para, una hora de fin. Mientras no tiene fin, la sesión está «en marcha» (es el cronómetro).

- Un técnico puede tener **como máximo 2 sesiones en marcha a la vez** (`MAX_OPEN_SESSIONS` en `src/domain/sessions/session.ts`).
- Una tarea no puede tener dos sesiones en marcha a la vez. Si se pide iniciar una tarea que ya está en marcha, no se crea otra: se devuelve la que ya existe. Eso se llama **idempotencia** (repetir la petición da el mismo resultado). Lo garantiza un índice único de la base de datos (`work_sessions_one_open_per_task`, migración 010) y lo prueba el contrato del repositorio («iniciar una tarea que ya tiene sesión abierta devuelve la existente y no crea otra fila», `test/persistence/session-repository-contract.ts`).
- Una tercera sesión se rechaza con el mensaje «Ya tienes dos tareas en marcha. Para una tercera, para antes una de ellas.» (`src/domain/sessions/session-service.ts`; prueba «rechaza la tercera sesión simultánea con un mensaje claro (S6.2)» en `test/domain/sessions/session-service.test.ts`).
- «Simultáneas» usa intervalos `[inicio, fin)`: si una sesión termina justo cuando otra empieza, no coinciden (`maxSimultaneous` en `src/domain/sessions/session.ts`).
- El límite lo aplica el repositorio dentro de una transacción con un cerrojo por técnico, para que dos peticiones a la vez no lo superen (`src/persistence/postgres-session-repository.ts`, `startWithinLimit`; prueba «varias iniciaciones simultáneas del mismo técnico nunca dejan más de 2 abiertas» en el contrato, que se ejecuta en memoria y, cuando hay base de pruebas, en PostgreSQL).

## La hora la pone el servidor

Al pulsar «Empezar» o «Parar», la hora la pone **el servidor** con su propio reloj (`now()` dentro de `createSessionService`). Ni el widget ni el modelo pueden enviar una hora:

- Los contratos de `iniciar_tarea` y `parar_tarea` solo tienen el campo `tarea_id`, y son estrictos: cualquier campo desconocido (por ejemplo `inicio` o `fin`) invalida la petición (`src/mcp/session-contracts.ts`; pruebas «entrada estricta (S6.1)» en `test/mcp/start-task.test.ts` y `test/mcp/stop-task.test.ts`).
- La función de dominio tampoco admite una hora: aunque alguien se la colara por casting, se ignora (`test/domain/sessions/session-service.test.ts`: «ignora cualquier hora, propietario o id que llegue por casting» y «ignora una hora de fin enviada por casting»).
- Al parar, el fin es la hora del servidor; si el reloj no avanzó, queda 1 ms después del inicio para que nunca haya un fin igual o anterior al inicio.

La hora que se **muestra** (en hora de Madrid) es **orientativa**: la válida es siempre la del servidor.

## Se guarda lo real y se calcula lo derivado

- **Se guarda** (tabla `app.work_sessions`, migración 010): tarea, propietario, inicio, fin, fecha de creación, fecha de última modificación y fecha de anulación. Los instantes se guardan en **UTC** (`timestamptz`).
- **No se guarda** el reparto, las horas imputadas ni los totales: se calculan cada vez que se consultan (`src/domain/hours/hours-service.ts`). Si alguien corrige una hora, el cálculo cambia solo y la corrección queda auditada.
- Se muestra en hora de **Europe/Madrid** (`src/domain/time/madrid-time.ts`, con `Intl`, sin dependencias).

## El reparto: paso a paso

**Regla (S1 del plan):** cuando dos sesiones del mismo técnico coinciden, el tiempo de ese rato se reparte a partes iguales. Así las horas imputadas nunca superan las trabajadas. El reparto es **solo entre las sesiones de un mismo técnico**; dos técnicos distintos no se reparten entre sí (`test/domain/hours/hours-service.test.ts`: «el reparto es por técnico: sesiones simultáneas de técnicos distintos no se reparten entre sí»).

El algoritmo es la función pura `allocateTime` (`src/domain/time/allocation.ts`):

1. **Reunir los instantes.** Se juntan todos los inicios y finales de todas las sesiones, sin repetir, y se ordenan.
2. **Cortar en tramos.** Entre dos instantes consecutivos hay un «tramo». Dentro de un tramo, el conjunto de sesiones en marcha no cambia.
3. **Repartir cada tramo.** Si en un tramo de duración L corren k sesiones, cada una recibe L / k. Un tramo en el que no corre ninguna sesión (un hueco) no suma nada.
4. **Sumar** lo que cada sesión recibió en todos sus tramos. Las sesiones de la misma tarea se suman por tarea.
5. **Tiempo trabajado.** Es la suma de las duraciones de los tramos en los que corre al menos una sesión, es decir, la **unión** de los intervalos: el tiempo real en el que el técnico estuvo trabajando, sin contar dos veces el solape.

Detalle técnico: el cálculo se hace en milisegundos enteros. Si L no es divisible entre k, cada sesión recibe `floor(L / k)` y los milisegundos que sobran se dan de uno en uno a las primeras sesiones, en un orden estable (por tarea, inicio, fin y posición). Así la suma de un tramo es **exactamente** L. Ejemplo mínimo: 1 ms compartido entre dos sesiones va entero a la primera por identificador de tarea y la otra recibe 0 (`test/domain/time/allocation.test.ts`).

### Ejemplo 1: tres sesiones con solape parcial

Un técnico (alias `TEC-0001`) trabaja un día con tres tareas ficticias P, Q y R. Horas de Madrid:

| Tarea | Inicio | Fin | Duración propia |
| ----- | ------ | --- | --------------- |
| P | 08:00 | 10:00 | 2 h |
| Q | 09:00 | 11:00 | 2 h |
| R | 10:30 | 12:00 | 1,5 h |

Nunca hay más de dos a la vez (de 09:00 a 10:00 corren P y Q; de 10:30 a 11:00 corren Q y R), así que el límite se cumple. Los instantes ordenados son 08:00, 09:00, 10:00, 10:30, 11:00 y 12:00. Los tramos son:

| Tramo | Duración | Corren | Reparto |
| ----- | -------- | ------ | ------- |
| 08:00 a 09:00 | 60 min | P | P recibe 60 min |
| 09:00 a 10:00 | 60 min | P y Q | 30 min para P y 30 min para Q |
| 10:00 a 10:30 | 30 min | Q | Q recibe 30 min |
| 10:30 a 11:00 | 30 min | Q y R | 15 min para Q y 15 min para R |
| 11:00 a 12:00 | 60 min | R | R recibe 60 min |

Resultado, a mano:

- P = 60 + 30 = 90 min = **1,50 h**
- Q = 30 + 30 + 15 = 75 min = **1,25 h**
- R = 15 + 60 = 75 min = **1,25 h**
- Total imputado = 240 min = **4 h**
- Tiempo trabajado: de 08:00 a 12:00 no hay huecos, así que son 4 h. **Imputado = trabajado.**

Fíjate en que la suma de las duraciones propias (2 + 2 + 1,5 = 5,5 h) es mayor que el tiempo real (4 h). Si se imputara cada tarea por separado, se facturarían 1,5 h que no existieron. El reparto lo evita.

**Cómo se comprobó:** se ejecutó la función real `allocateTime` y `roundHoursLargestRemainder` del repositorio con estas mismas sesiones (en UTC, un día de verano) y dieron `[1,5; 1,25; 1,25]` horas, tiempo trabajado 4 h y filas redondeadas `[1,5; 1,25; 1,25]` con total 4. Es una comprobación manual puntual con un script de una línea; no se guardó como prueba nueva. Las pruebas automáticas del plan con el ejemplo 9:00-11:00 y 10:00-12:00 sí existen (`test/domain/time/allocation.test.ts`, primer caso).

### Ejemplo 2: dos sesiones que empiezan a la vez

| Tarea | Inicio | Fin |
| ----- | ------ | --- |
| S | 14:00 | 16:00 |
| T | 14:00 | 15:00 |

Los instantes son 14:00, 15:00 y 16:00. De 14:00 a 15:00 corren las dos (60 min, 30 para cada una); de 15:00 a 16:00 corre solo S (60 min).

- S = 30 + 60 = 90 min = **1,5 h**
- T = **0,5 h**
- Total imputado = 2 h; tiempo trabajado (de 14:00 a 16:00) = 2 h. **Coinciden.** Las duraciones propias sumarían 3 h.

Comprobado igual que el ejemplo 1: la función real devolvió `[1,5; 0,5]` y tiempo trabajado 2 h.

### Por qué nunca se factura de más

- En cada tramo, el reparto suma **exactamente** la duración del tramo (por la aritmética entera con los milisegundos sobrantes).
- Por tanto, la suma imputada es exactamente la suma de los tramos con alguna sesión en marcha: el tiempo trabajado, con el solape contado **una sola vez**.
- Ninguna sesión recibe más que su propia duración, porque en cada tramo en el que corre recibe como mucho `ceil(L / k)`, que no pasa de L.

Esto lo comprueba una **prueba de propiedad** con fast-check: genera sesiones aleatorias y exige que la suma imputada sea igual al tiempo trabajado, que ninguna sesión reciba un valor negativo ni mayor que su duración, y que el resultado no dependa del orden de entrada (`test/domain/time/allocation.property.test.ts`). El plan pide al menos 1000 casos generados; el fichero configura `numRuns: 1000` por propiedad. Este documento no cuenta una ejecución concreta.

## Redondeo: que el total cuadre con las filas

Mostrar horas con 2 decimales puede descuadrar: tres partes de 20 minutos son 0,3333 h cada una; redondeadas por separado dan 0,33 + 0,33 + 0,33 = 0,99, pero el total es 1,00. Se evita con el método del **resto mayor** (`roundHoursLargestRemainder`, `src/domain/time/rounding.ts`):

1. El total exacto se redondea a céntimos de hora (mitad hacia arriba).
2. Cada fila se redondea hacia abajo y se anota lo que se perdió.
3. Lo que falta hasta el total se reparte de un céntimo en un céntimo a las filas que más perdieron; a igualdad, gana la fila que va antes en la lista.

Ejemplo: tres tareas U, V y W de 20 minutos cada una, una tras otra (07:00-07:20, 07:20-07:40 y 07:40-08:00). Total exacto 1 h = 100 céntimos. Cada fila: 33 céntimos y se pierden 12 000 ms (todas igual). Faltan 1 céntimo; a igualdad gana la primera. Resultado: **0,34 + 0,33 + 0,33 = 1,00**. Se ejecutó la función real y dio `[0,34; 0,33; 0,33]` con total 1. Cada fila difiere como mucho 0,01 h de su valor exacto (`test/domain/time/rounding.test.ts`, incluida una prueba de propiedad).

En las respuestas, las filas se ordenan por alias y por tarea, y el total es siempre la suma exacta de las filas mostradas (`src/domain/hours/hours-service.ts`).

## Medianoche y cambios de hora

- Todo se **calcula en UTC**; la hora de Madrid solo sirve para mostrar y para agrupar por día o por mes. Así un cambio de hora no descuadra la duración real.
- Para el «total imputado en el día», una sesión que pasa de medianoche se parte en trozos por día de Madrid (`splitByMadridDay`). La suma de los trozos es siempre la duración real en UTC.
- **Cambios de hora.** El último domingo de marzo el día de Madrid dura 23 h y el último domingo de octubre dura 25 h. Se comprobó con la función real: una sesión de 22:00 UTC del 27 de marzo de 2027 a 23:00 UTC del 28 de marzo se parte en 1 h el día 27, **23 h** el día 28 y 1 h el día 29; una de 22:00 UTC del 24 de octubre de 2026 a 23:30 UTC del 25 se parte en **25 h** el día 25 y 0,5 h el día 26. Hay pruebas automáticas de días de 23 h y de 25 h con fechas de ejemplo (`test/domain/time/madrid-time.test.ts`).
- **No comprobado:** el comportamiento con el reloj real del sistema durante un cambio de hora real. Las pruebas usan fechas fijas y un reloj inyectable.

## A qué mes pertenece una sesión

Una sesión pertenece al **mes de Madrid en el que EMPEZÓ**, aunque termine en el siguiente (`sessionMonth` en `src/domain/time/madrid-time.ts`; supuesto L5 del registro de la parte). Ese mes es el que se mira para el cierre de mes (D11). Ejemplo: una sesión que empieza el 30 de noviembre de 2026 a las 23:30 UTC ya es 1 de diciembre en Madrid y pertenece a `2026-12`.

Consecuencia: si el mes en que empezó está cerrado, no se puede iniciar, parar, corregir ni anular (ver más abajo).

## Marca de revisión: más de 10 horas

Una sesión de **más de 10 horas** queda marcada con `revisar` (`needsReview` en `src/domain/time/session-review.ts`). Es estrictamente mayor: exactamente 10 h no se marca, 10 h y 1 ms sí (`test/domain/time/session-review.test.ts`). Una sesión en marcha se mide contra la hora del servidor. Sirve para detectar **cronómetros olvidados**: «Mi trabajo» los marca y «Mi equipo» avisa al responsable. La marca no cambia las horas; solo avisa.

## Correcciones y anulaciones

- **Quién:** solo el **técnico propietario**, y solo sobre sus propias sesiones. Responsables, Administración y Dirección no pueden (D8). Una sesión ajena y una que no existe responden igual: «no encontrada».
- **Cuándo:** solo con el **mes abierto** (D11). Con el mes cerrado se deniega para todos, con el error genérico `no_autorizado`. Si la corrección mueve el inicio a otro mes, ese mes también debe estar abierto.
- **Qué se cambia:** `corregir_sesion` solo cambia inicio y/o fin (en ISO UTC); cualquier otro campo se rechaza. El fin debe ser posterior al inicio y ninguna fecha puede estar en el futuro. Una corrección que dejara más de 2 sesiones simultáneas se rechaza.
- **Anular:** `anular_sesion` es un borrado lógico (marca `deleted_at`; la fila no se borra). Una sesión anulada libera su hueco entre las dos en marcha y no cuenta en ninguna suma.
- **Auditoría:** cada corrección y cada anulación escribe una fila en `app.audit_changes` con el **valor anterior y el nuevo** (en una anulación, solo el anterior), en la **misma transacción** que el cambio: si falla la auditoría, el cambio no se aplica. Solo se guardan identificadores e instantes ISO, nunca el propietario ni nombres (`src/domain/sessions/session-change-record.ts`). Un cambio que no cambia nada no se guarda ni se audita.
- Una sesión cerrada no se reabre al corregir (supuesto L5).
- Pruebas: bloques «corregir», «anular» y «mes cerrado (D11)» de `test/domain/sessions/session-service.test.ts`; contrato de repositorio (`corregir`, `anular`, «si falla la auditoría…») en `test/persistence/session-repository-contract.ts`; y por herramienta `test/mcp/correct-session.test.ts` y `test/mcp/cancel-session.test.ts`.
- **Observación:** `anular_sesion` **no** exige el permiso temporal de un solo uso que sí exige `borrar_tarea`. Está documentado en el código como «cosa de la capa MCP» y la herramienta no lo pide. El responsable no ha decidido si debe exigirlo.
- **Nota (2026-11-26, decisión del responsable):** la observación anterior queda **superada**. `anular_sesion` pide ahora el **permiso de un solo uso**, en dos pasos, como `borrar_tarea`: la primera llamada (solo `sesion_id`) comprueba con la política que se puede anular y devuelve `{ status: "confirmacion_requerida", confirmacion, caduca_en }`, sin anular ni auditar; la segunda (`sesion_id` y `confirmacion`) gasta el permiso y devuelve `{ status: "anulada", sesion_id }`. El permiso es de un solo uso, caduca a los 2 minutos y va ligado a la persona, al recurso exacto (tipo `sesion`) y a la sesión de Keycloak (`sid`); un permiso de tarea o de presupuesto con el mismo identificador no sirve. El servicio revalida el mes antes de borrar. Pruebas automáticas: `test/mcp/cancel-session.test.ts` (bloques «paso 1», «paso 2» y «un permiso que no vale»). **No comprobado:** ningún widget llama todavía a `anular_sesion` ni a `corregir_sesion`, así que no hay pantalla de confirmación construida ni prueba manual.

### Tope de duración al corregir (7 días)

`corregir_sesion` rechaza que una sesión dure **más de 7 días** (`MAX_SESSION_MS` en `src/domain/sessions/session.ts`; mensaje «Una sesión no puede durar más de 7 días.»). Motivo: un año mal escrito haría que cada consulta de horas recorriera décadas día a día y bloqueara el servidor (hallazgo B3 del verificador, arreglado). **Es un tope de seguridad elegido por el orquestador, no una regla del plan.** Se comprueba después del mes abierto, para que una denegación por mes cerrado gane a un error de entrada. Prueba automática: `test/domain/sessions/session-service.test.ts` (caso «la sesión duraría más de 7 días»).

## Al cerrar el mes se cierran las sesiones abiertas

**Decisión del responsable (2026-11-26):** «si administración cierra el mes, que se cierren las tareas abiertas. Y si el técnico debe abrirlo nuevamente, porque no está finalizada que la vuelve a crear. Porque si se queda abierta, mientras se dan cuenta, administracion abre o no abre... se computan horas que no debieran.» Resuelve el hallazgo B2.

- Al cerrar un mes, las sesiones **abiertas que EMPEZARON en él** (mes de Madrid) se cierran con fin = el **menor** entre el instante del cierre y las 00:00 de Madrid del día 1 del mes siguiente (`closeMonth` en `src/domain/period-service.ts`). Así nunca se computan horas fuera del mes cerrado.
- El cierre del mes, el cierre de las sesiones y su auditoría son **una sola transacción** (`closeMonthAudited`, `src/persistence/postgres-period-repository.ts`). Cada sesión cerrada deja una fila en `app.audit_changes`: acción `corregir`, recurso `sesion`, valor anterior `endedAt: null` y nuevo con el fin y la marca `cierreDeMes`. Si falla cualquiera, no se aplica ninguno.
- **Reabrir el mes NO reabre las sesiones.** Si la tarea no estaba terminada, el técnico crea una sesión nueva.
- `closeMonth` devuelve el número de sesiones cerradas (sin nombres ni identificadores de técnico).
- Pruebas automáticas: `test/domain/period-close-sessions.test.ts` (en memoria: ejemplo de una sesión que empieza a las 17:00 del día 30 y suma 7 h, cambios de hora, atomicidad, reabrir) y `test/persistence/postgres-period-close-sessions.integration.test.ts` (PostgreSQL; **no se ejecutó al escribir este documento**).
- **NO COMPROBADO:** no existe todavía una herramienta MCP de «cerrar mes» (solo el servicio y sus pruebas automáticas) y no hay prueba manual.
- **Desajuste UTC/Madrid:** RESUELTO (2026-11-26, commit 6cb1a8a, segunda verificación independiente): `monthOf` e `isOpenFor` calculan ahora el mes en Europe/Madrid, igual que el cierre de sesiones, así que tareas, sesiones y cierre usan el mismo mes. Prueba automática: `test/domain/period-madrid-month.test.ts`. Los meses ya cerrados guardados se leen con el borde de Madrid (sin migración: la clave `AAAA-MM-01` no cambia). No hay prueba manual. Antes del arreglo, isOpenFor y monthOf de la Parte 10 usaban el mes UTC y una sesión iniciada entre las 00:00 y las 02:00 de Madrid del día 1 podía quedar sin poder pararse.

## Lo que NO es

Las horas de esta parte sirven para **imputar tiempo a clientes y presupuestos** (D7). **No** son:

- un **registro de jornada** (no se registra cuándo entra o sale una persona del trabajo), ni
- una **evaluación de rendimiento** de nadie.

Por eso iniciar y parar son escrituras acotadas **sin confirmación** desde el widget (D7): cuentan tiempo, no cierran ni facturan nada. Ningún dato de esta parte debe reutilizarse para controlar horarios ni para valorar a las personas; ver `docs/privacidad/horas-parte-12.md`.

## Herramientas

El servidor decide siempre los permisos con la función de autorización (`src/security/authorization.ts`); la visibilidad «Solo App» es una promesa del host, no un control.

| Herramienta | Quién la ve | Quién puede usarla | Qué hace |
| ----------- | ----------- | ------------------ | -------- |
| `iniciar_tarea` | Modelo y App | Solo el técnico propietario de la tarea | Abre una sesión con la hora del servidor; rechaza una tercera; si ya estaba en marcha, devuelve la sesión existente |
| `parar_tarea` | Modelo y App | Solo el técnico propietario | Cierra la sesión abierta de esa tarea con la hora del servidor |
| `corregir_sesion` | Solo App | Solo el técnico propietario, mes abierto | Cambia inicio o fin, con auditoría de valor anterior y nuevo |
| `anular_sesion` | Solo App | Solo el técnico propietario, mes abierto | Borrado lógico, con auditoría |
| `mi_trabajo` | Modelo y App | Técnico (cada rol ve solo lo suyo; ver `docs/roles-y-permisos.md`) | Cronómetros en marcha, tareas abiertas y total imputado hoy; abre el widget «Mi trabajo» |
| `mi_equipo` | Modelo y App | Responsable (su equipo, en las fechas a su cargo) y Administración (todos). Técnico y Dirección: `no_autorizado` | Totales de la semana por alias y por cliente, horas sin presupuesto y avisos de más de 10 h; solo lectura; abre el widget «Mi equipo» |
| `consultar_horas` | Modelo y App | Técnico (lo suyo), responsable (equipo), Administración (todo); Dirección recibe un **resumen** salvo que indique un motivo | Horas entre dos días de Madrid, con filtros por cliente, proyecto y presupuesto |

Los contratos están en `src/mcp/session-contracts.ts` y `src/mcp/hours-contracts.ts`. Las cuatro herramientas de escritura cuentan para los límites de escrituras por minuto y por día (`WRITE_TOOLS` en `src/http/rate-limit.ts`; `test/http/rate-limit.test.ts`).

## Las tareas se amplían (S5)

Desde la migración 010 una tarea puede llevar cliente, subcliente, presupuesto, proyecto y bloque. Todas las columnas son opcionales para no tocar las tareas existentes. El servicio de tareas comprueba cada vínculo contra el catálogo y la base lo refuerza con claves ajenas compuestas: un subcliente solo con su cliente y un presupuesto solo del mismo cliente (prueba 10 del plan: «una tarea no puede vincularse a un presupuesto de otro cliente», `test/domain/task-catalog-links.test.ts` y `test/mcp/task-catalog-links.test.ts`). El servidor real ya consulta las sesiones para decidir si algo «tiene horas» y por tanto no se puede borrar (`PostgresHoursUsage`, `src/persistence/postgres-hours-usage.ts`; `test/persistence/postgres-hours-usage.integration.test.ts`).

## Lo que NO está comprobado

Todo lo siguiente **no se ha ejecutado de verdad**:

- Los widgets «Mi trabajo» y «Mi equipo» **en un cliente real** (Claude Desktop). Solo tienen pruebas automáticas de componentes (`test/views/mi-trabajo/`, `test/views/mi-equipo/`).
- El **build de las vistas** (los widgets se probaron como código fuente; el servidor de pruebas usa vistas vacías).
- La **prueba manual con el Keycloak de desarrollo** de las herramientas nuevas.
- La **medida real de rendimiento** del cálculo de horas (se calcula al consultar, sobre las sesiones del rango; no hay prueba de carga).
- El comportamiento con el **reloj real durante un cambio de hora**.
- Las pruebas de PostgreSQL de sesiones y de horas (incluida la concurrencia) pasaron el 2026-11-26 contra la base de pruebas del contenedor de desarrollo, dentro de la suite completa. No se han ejecutado contra una base vacía, que es lo que usa la CI: se comprobará en la PR.
- Es **prueba automática**, no prueba manual, todo lo que aquí se atribuye a un fichero de `test/`.
