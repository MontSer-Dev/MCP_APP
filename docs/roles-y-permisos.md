# Roles y permisos

Parte 10. Responde al criterio de aceptación del plan: «Puedes explicar qué ve exactamente cada rol y por qué.»

**Actualizado en la Parte 11** (catálogos y presupuestos): todos los roles ven la lista básica de presupuestos, solo Administración los gestiona, y hay cuatro herramientas nuevas (ver [Catálogos y presupuestos](#catálogos-y-presupuestos-parte-11)).

**Cómo leer este documento.** Cada afirmación sobre el código cita el fichero o la prueba que la fija. Lo que todavía no existe está en la sección [Todavía no existe](#todavía-no-existe), no en las tablas de cada rol.

**Sin datos reales.** Los ejemplos usan datos sintéticos (el alias `TEC-0001`). En el chat solo circula el alias, nunca el nombre, el `tecnico_id`, el `subject` ni los tokens (CLAUDE.md, D5).

## Reglas que valen para todos los roles

1. **Una sola función decide.** Toda decisión de acceso pasa por `authorize` en `src/security/authorization.ts`. El dominio solo define la pregunta y la respuesta (`src/domain/authorization.ts`) y recibe la función inyectada. Ninguna herramienta ni servicio comprueba permisos por su cuenta (CLAUDE.md). La prueba que recorre todas las combinaciones es `test/security/permission-matrix.test.ts` («una prueba por cada combinación de rol, acción y propietario del dato»).
2. **Si no lo permite expresamente, se deniega.** `authorize` devuelve `{ allowed: false }` ante un rol desconocido, una relación desconocida, una acción desconocida o una combinación que no figura en su política. Lo fija el bloque «denegar por defecto» de `test/security/permission-matrix.test.ts`.
3. **Un rol por persona.** El rol sale del claim `realm_access.roles` del token de acceso ya verificado, con la función `roleFromClaims` (`src/auth/caller-role.ts`). Se ignoran los roles que no son de la aplicación (`offline_access`, `uma_authorization`…). Si no queda ningún rol conocido, o queda más de uno, el rol es `null` y `authorize` deniega todo. Lo fija `test/auth/role-claims.test.ts` (también: un campo `role` o `roles` fuera de `realm_access` no concede nada). La decisión de que el rol sea de realm y de que dos roles equivalgan a ningún acceso es del ADR-005 (`docs/adr/005-origen-del-rol-y-de-la-jerarquia.md`); la segunda está marcada allí como *supuesto*.
4. **Identidad y rol salen solo del contexto autenticado.** Nunca de los argumentos de una herramienta ni del widget. `src/auth/oauth-provider.ts` pone el rol al mapear el token, y `createCurrentActor` toma el id interno del traductor de identidad y el rol del contexto (`test/mcp/write-abuse.test.ts`: «currentActor toma el id del traductor de identidad y el rol del contexto»).
5. **El filtrado se hace en la consulta.** El repositorio recibe el conjunto visible (`VisibleSet`, `src/domain/team.ts`) y lo aplica dentro de la consulta (`findActiveVisibleById` y `findActiveVisible` en `src/domain/task-repository.ts`). Nunca se carga todo para descartar después (POL-005). Lo que queda fuera del conjunto visible responde «no encontrada», igual que lo que no existe (`test/persistence/task-repository-contract.ts`, bloque «conjunto visible», que se ejecuta en memoria y en PostgreSQL).

## Qué ve y qué puede hacer cada rol

Las columnas «Ámbito» son los valores que devuelve `authorize` (`Scope`): `propio`, `equipo`, `todos`, `resumen`, `detalle_con_motivo` y `sin_propietario`. Un guion indica que se deniega.

### Técnico

| Acción | Sobre lo suyo | Sobre su equipo o lo ajeno |
| ------ | ------------- | -------------------------- |
| Ver tareas y horas | Sí, ámbito `propio` | Deniega |
| Pedir informes (`generar_informe`, `descargar_informe`) | **Deniega** (decisión de la persona responsable, 2026-11-27: sustituye a «pedir su informe» del plan V5) | Deniega |
| Crear, corregir, borrar (lógico) y cronómetros | Sí, ámbito `propio`, solo con el mes abierto | Deniega |
| Catálogos (clientes, subclientes, proyectos, bloques) | Sí | Sí (`sin_propietario`) |
| Presupuestos: ver la lista básica | Sí (`sin_propietario`) | Sí (`sin_propietario`) |
| Presupuestos: gestionar | Deniega | Deniega |
| Detalle por técnico, cerrar o reabrir mes, usuarios | Deniega | Deniega |

**Por qué (D8).** Las horas de una persona son suyas: solo el propio técnico las crea y las corrige, porque son la base de la facturación a clientes y deben poder atribuirse a quien las hizo. Nadie más escribe sobre ellas, ni siquiera un responsable.

**Dónde se impone.** `scopeFor` y `readScope` en `src/security/authorization.ts`; `test/security/permission-matrix.test.ts`; para las tareas existentes, `test/domain/task-access.test.ts` y `test/domain/task-month-audit.test.ts`.

### Responsable

| Acción | Sobre lo suyo | Sobre su equipo | Sobre lo ajeno |
| ------ | ------------- | --------------- | -------------- |
| Ver tareas y horas, y pedir informes | Sí, `propio` | Sí, ámbito `equipo`, solo en las fechas en que el técnico estuvo a su cargo | Deniega |
| Crear, corregir, borrar y cronómetros | Deniega | Deniega | Deniega |
| Catálogos | Sí | Sí | Sí |
| Presupuestos: ver la lista básica | Sí | Sí | Sí |
| Presupuestos: gestionar | Deniega | Deniega | Deniega |
| Detalle por técnico, cerrar o reabrir mes, usuarios | Deniega | Deniega | Deniega |

**Por qué (D2, D8).** El responsable necesita ver cómo va su equipo, pero solo mientras lo tuvo a su cargo: si un técnico cambia de equipo, el nuevo responsable no ve el pasado ni el anterior ve el futuro. Y es solo lectura, porque las horas las corrige quien las hizo.

**Dónde se impone.**

- La decisión de ámbito, en `readScope` (`src/security/authorization.ts`).
- Las fechas, en `visibleWindows` (`src/domain/team.ts`): cada asociación da una ventana `[validFrom, validTo)` aplicada a la fecha de creación (`createdAt`) de la tarea, y `validTo` nulo significa «vigente». Prueba: `test/domain/team-visibility.test.ts`.
- La consulta, en el repositorio: «responsable de otro equipo no ve nada: no encontrada» y «tras un cambio de equipo, lo que veía antes del cambio no cambia» (`test/persistence/task-repository-contract.ts`).
- La base de datos, en `migrations/app/006-roles-hierarchy-periods-audit.sql`: un técnico tiene como mucho un responsable en cada fecha, nadie se asocia consigo mismo, el historial no se borra ni se reescribe (una asociación solo se cierra una vez) y nadie es a la vez técnico y responsable en fechas solapadas (un solo nivel). Pruebas: `test/persistence/postgres-team-repository.integration.test.ts` y `test/persistence/in-memory-team-repository.test.ts`.

### Administración

| Acción | Resultado |
| ------ | --------- |
| Ver tareas y horas, y pedir informes | Sí, ámbito `todos` |
| Crear, corregir, borrar y cronómetros | Deniega (solo lectura sobre tareas y horas) |
| Cerrar y reabrir mes | Sí, `sin_propietario`, con auditoría |
| Presupuestos: ver (lista básica) y gestionar | Sí (gestionar es solo suyo) |
| Catálogos | Sí |
| Usuarios, roles y asociaciones | La función lo permite (`gestionar_usuarios`), pero no hay herramienta MCP ni interfaz todavía (D15; ver «Todavía no existe») |
| Detalle por técnico de Dirección | Deniega (no es de su rol) |

**Por qué (D8, D10, D11, D15).** Administración ve todo para poder cerrar el mes y para revisar, pero no escribe horas ajenas: corregir un mes cerrado se hace reabriéndolo, para que el técnico propietario corrija lo suyo y Administración lo vuelva a cerrar. Los presupuestos son suyos. Usuarios, roles y asociaciones se gestionan fuera del chat, para que el modelo no pueda tocarlos.

**Dónde se impone.** `scopeFor` y `onlyRoles` en `src/security/authorization.ts`; el cierre en `src/domain/period-service.ts` (`test/domain/period-service.test.ts`: solo Administración cierra o reabre, cerrar dos veces se rechaza, el cierre y la reapertura quedan auditados con antes y después).

### Dirección

| Acción | Resultado |
| ------ | --------- |
| Ver tareas y horas, y pedir informes | Solo resúmenes (ámbito `resumen`), sin indicar motivo |
| Detalle por técnico | Sí, ámbito `detalle_con_motivo`, solo indicando un motivo; la consulta queda auditada con el motivo |
| Crear, corregir, borrar y cronómetros | Deniega |
| Presupuestos: ver la lista básica | Sí. Gestionarlos, no |
| Catálogos | Sí |
| Cerrar o reabrir mes, usuarios | Deniega |

**Por qué (D2).** Dirección necesita la visión global, pero ver el trabajo de una persona concreta es una excepción que se justifica y se registra. Un motivo vacío o formado solo por espacios se trata como ausente.

**Dónde se impone.**

- `authorize` exige un motivo no vacío para `ver_detalle` (`src/security/authorization.ts`).
- `requestDetail` (`src/domain/detail-access.ts`) deja el rastro en la auditoría antes de conceder el detalle: si la auditoría falla, la consulta falla. El motivo admite como máximo 500 caracteres.
- Pruebas: `test/domain/detail-access.test.ts` (con motivo hay detalle y queda auditado; sin motivo, motivo vacío o de más de 500 caracteres, no; los demás roles no pueden; la entrada auditada no lleva tokens ni `subject`) y el bloque «detalle por técnico de Dirección (D2)» de `test/security/permission-matrix.test.ts`.
- A Dirección solo le llega el alias (`TEC-0001`), nunca nombres ni `tecnico_id` (CLAUDE.md, D1).

## Catálogos y presupuestos (Parte 11)

Decisiones del responsable para esta parte (`odd/tasks/parte-11-catalogos-importacion.md`, S8 y L2): **todos los roles ven la lista básica de presupuestos** (número, cliente, proyecto y estado) para poder elegirlos; **solo Administración los modifica**. Antes de esta parte solo los veían Administración y Dirección. Los demás catálogos (clientes, subclientes, proyectos y bloques) los gestiona cualquier rol conocido, **solo desde la App**, nunca desde el modelo.

| Acción de `authorize` | Quién | Dónde se fija |
| --------------------- | ----- | ------------- |
| `presupuesto_ver` | Los cuatro roles, ámbito `sin_propietario`. Un rol nulo, no | `scopeFor` en `src/security/authorization.ts`; `test/security/permission-matrix.test.ts` (`sameForAll("presupuesto_ver", …, "sin_propietario")`) |
| `presupuesto_gestionar` | Solo Administración | `scopeFor` y `onlyRoles` en `src/security/authorization.ts`; misma prueba |
| `catalogo` | Los cuatro roles, ámbito `sin_propietario`. Un rol nulo, no | `scopeFor` en `src/security/authorization.ts`; misma prueba |

**Un rol nulo no puede nada.** Un token sin rol conocido (o con dos) da rol `null` y `authorize` deniega: no busca clientes, no lista presupuestos, no gestiona nada. Lo fijan `test/mcp/search-clients.test.ts` («un rol nulo se deniega»), `test/mcp/list-budgets.test.ts`, `test/mcp/manage-catalog.test.ts` («un token sin rol (rol nulo) no puede nada»), `test/domain/catalog/catalog-service.test.ts` («un rol nulo se deniega en todo, sin tocar datos ni auditoría») y `test/server-composition.test.ts` («un token sin rol no puede nada de catálogos ni de presupuestos»).

### Herramientas nuevas

| Herramienta | Quién la ve | Quién puede usarla | Qué hace | Dónde se fija |
| ----------- | ----------- | ------------------ | -------- | ------------- |
| `buscar_clientes` | Modelo y App | Los cuatro roles | Busca clientes **activos** por parte del nombre (sin mayúsculas ni acentos) y devuelve ninguna, una o varias coincidencias. No hay forma de pedir inactivos | `src/mcp/tools/search-clients.ts`; `test/mcp/search-clients.test.ts` |
| `listar_presupuestos` | Modelo y App | Los cuatro roles ven la lista básica; pedir inactivos (`incluir_inactivos`) solo Administración (`no_autorizado` para los demás) | Presupuestos de un cliente o de un proyecto, con número, estado y si están activos | `src/mcp/tools/list-budgets.ts` y `listBudgets` en `src/domain/catalog/budget-service.ts`; `test/mcp/list-budgets.test.ts` |
| `gestionar_catalogo` | Solo App (`visibility: ["app"]`) | Los cuatro roles | Crear, editar, desactivar y reactivar clientes, subclientes, proyectos y bloques; avisa de duplicados. **No hay operación de borrar** | `src/mcp/tools/manage-catalog.ts`; `test/mcp/manage-catalog.test.ts` («el rol %s gestiona catálogos», «es solo App») |
| `gestionar_presupuestos` | Solo App (`visibility: ["app"]`) | **Solo Administración** | Crear, editar, desactivar, reactivar y borrar (borrado lógico, con un permiso de un solo uso en dos pasos) presupuestos | `src/mcp/tools/manage-budgets.ts`; `test/mcp/manage-budgets.test.ts` (bloque «quien no es Administración no puede nada»); con el servidor real, `test/server-composition.test.ts` («solo Administración gestiona presupuestos; los demás ven la lista básica») |

**«Solo App» es una promesa del host, no un control.** `visibility: ["app"]` hace que el host no ofrezca la herramienta al modelo, pero el servidor no puede saber quién llama (H2; `docs/arquitectura.md`, F3). Por eso las dos herramientas de gestión pasan por la misma autorización y la misma validación aunque las llame el modelo: el único control es `authorize`, dentro de los servicios (`src/domain/catalog/catalog-service.ts` y `budget-service.ts`). Ninguna herramienta comprueba permisos por su cuenta. Las dos de gestión piden el ámbito `tareas:escribir` y cuentan para el límite de escrituras por persona (`WRITE_TOOLS` en `src/http/rate-limit.ts`; `test/http/rate-limit.test.ts`); `buscar_clientes` y `listar_presupuestos` piden `tareas:leer`.

**Límite conocido.** El campo `confirmar_duplicado` de `gestionar_catalogo` lo debería mandar solo la interfaz de confianza (el widget). Como la herramienta es la misma para quien llame, un modelo que consiguiera llamarla podría mandarlo; el contrato solo exige que sea el booleano `true` (`test/mcp/manage-catalog.test.ts`: «solo vale como booleano estricto»). El daño posible es crear un nombre parecido a otro existente, algo que cualquier rol conocido ya puede hacer; no abre ningún permiso. Cerrarlo del todo queda para la parte del widget «Catálogos».

**Qué se devuelve al modelo.** Solo campos del catálogo (identificador, nombre, estado, activo). Nunca nombres de técnicos, `tecnico_id`, `subject` ni tokens: los catálogos no tienen esos datos y cada herramienta tiene una prueba («la salida no lleva identificadores de técnicos ni del llamante»). Los nombres y números van como cadena JSON con un aviso de que son datos escritos por usuarios (`src/mcp/untrusted-text.ts`).

### Lo que no cambia

- Los catálogos y presupuestos no tienen propietario (`sin_propietario`): no cambian lo que cada rol ve de tareas y horas.
- Cada cambio de catálogo y de presupuesto deja una fila en `app.audit_changes` con valor anterior y nuevo, en la misma transacción (ver `docs/arquitectura.md`).

## «Mis tareas» frente a los ámbitos amplios

Las herramientas que existen hoy (`crear_tarea`, `listar_tareas`, `editar_tarea`, `completar_tarea`, `borrar_tarea`) son **«mis tareas»**. El servicio de tareas (`src/domain/task-service.ts`) siempre pregunta con `relation: "propio"` y siempre busca con `ownerId = actor.id`. Aunque la función devolviera un ámbito más amplio (`equipo`, `todos`, `resumen`), esas herramientas no lo usan. Lo fija `test/domain/task-month-audit.test.ts` («estas herramientas son "mis tareas": el ámbito amplio de la función no se usa»).

Consecuencia práctica: hoy un responsable, Administración o Dirección que llama a estas herramientas no ve ni cambia nada ajeno. Los ámbitos amplios llegarán con las herramientas de equipo y de horas (Parte 12 según el plan; la Parte 11 no las entregó); ver «Todavía no existe».

Los roles distintos del técnico (y un token sin rol) reciben `no_autorizado` en las cuatro escrituras, y la tarea no cambia. Lo fija `test/mcp/write-abuse.test.ts` («los roles distintos del técnico no escriben por ninguna herramienta») y `test/domain/task-month-audit.test.ts` («los roles distintos del técnico no escriben tareas por ninguna operación», «sin rol tampoco se lee nada»).

## Sesiones y horas (Parte 12)

Qué puede hacer cada rol con las sesiones (cronómetros) y las horas. Lo decide **solo** la función de autorización (`src/security/authorization.ts`); los servicios de sesiones y de horas no comprueban roles por su cuenta. Explicación del cálculo: `docs/horas-y-reparto.md`.

| Acción | Técnico | Responsable | Administración | Dirección | Rol nulo |
| ------ | ------- | ----------- | -------------- | --------- | -------- |
| Iniciar y parar un cronómetro (`iniciar_tarea`, `parar_tarea`) | Sí, solo sus tareas, mes abierto | Deniega | Deniega | Deniega | Deniega |
| Corregir o anular una sesión (`corregir_sesion`, `anular_sesion`, solo App) | Sí, solo las suyas, mes abierto | Deniega | Deniega | Deniega | Deniega |
| Abrir «Mi trabajo» (`mi_trabajo`) | Sí, lo suyo | Sí, lo suyo (su propio ámbito `propio`) | Sí, lo suyo | Sí, lo suyo | Deniega |
| Abrir «Mi equipo» (`mi_equipo`, solo lectura) | Deniega | Sí, su equipo en las fechas a su cargo | Sí, todos los técnicos con sesiones | Deniega | Deniega |
| Consultar horas (`consultar_horas`) | Lo suyo | Su equipo en las fechas a su cargo, y lo suyo | Todo | Resumen sin técnicos; el detalle por técnico solo indicando un motivo, que se audita | Deniega |

Notas, con la evidencia:

- **Escritura solo del técnico propietario (D8) y solo con el mes abierto (D11).** Iniciar usa la acción `crear`, parar y corregir usan `corregir`, anular usa `borrar`, siempre con relación `propio`. El mes que cuenta es el de Madrid en que **empezó** la sesión. Pruebas automáticas: `test/domain/sessions/session-service.test.ts` («pruebas de abuso: solo el técnico propietario escribe sesiones (S6.9, D8)» y «mes cerrado (D11)») y los bloques de abuso de `test/mcp/start-task.test.ts`, `stop-task.test.ts`, `correct-session.test.ts` y `cancel-session.test.ts`.
- **Nota (2026-11-26):** `anular_sesion` exige ahora el permiso de un solo uso en dos pasos (como `borrar_tarea`), y `corregir_sesion` rechaza duraciones de más de 7 días (tope de seguridad del orquestador, no del plan). Ver `docs/horas-y-reparto.md`. Ningún widget llama todavía a estas dos herramientas (no comprobado).
- **Cierre de mes y sesiones.** Solo Administración cierra el mes (`cerrar_mes`); al hacerlo se cierran las sesiones abiertas que empezaron en él y reabrir no las reabre. Todavía no hay herramienta MCP de cerrar mes: solo el servicio y sus pruebas automáticas (`test/domain/period-close-sessions.test.ts`).
- **La acción `cronometro` de la matriz no se usa.** El servicio de sesiones no la pregunta; usa `crear`, `corregir` y `borrar`. El resultado para cada rol es el mismo (solo el técnico propietario).
- **Una sesión o tarea ajena responde «no encontrada»,** igual que una que no existe.
- **`mi_trabajo`** siempre pregunta por el ámbito `propio` del solicitante: aunque la función devolviera uno más amplio, solo se leen las sesiones y tareas del propio solicitante. Un responsable, Administración o Dirección que lo abra verá sus propias sesiones (normalmente ninguna, porque no pueden iniciarlas). `test/mcp/hours-abuse.test.ts` («mi_trabajo solo enseña cronómetros y tareas propios, nunca los de otro técnico»).
- **`mi_equipo` para Administración** sale del código (la función devuelve el ámbito `todos`) y no tiene una prueba propia por herramienta. Técnico, Dirección y rol nulo reciben `no_autorizado` (`test/mcp/my-team.test.ts`, `test/domain/hours/hours-abuse.test.ts`).
- **Responsable:** ve a un técnico solo desde la fecha en que está a su cargo y hasta la de cierre (intervalo semiabierto); la ventana se aplica al **inicio** de la sesión (supuesto del servicio de horas). `test/domain/hours/hours-abuse.test.ts` («un responsable solo ve a su equipo, y desde la fecha en que está a su cargo» y «un técnico que deja el equipo deja de verse…»).
- **Dirección (D2):** sin motivo, solo resúmenes; con motivo, detalle con alias y consulta auditada; si la auditoría falla, no hay detalle (`test/domain/hours/hours-abuse.test.ts`, bloque «dirección (D2)»).
- **Presupuestos, clientes, proyectos y bloques:** no cambian respecto a la Parte 11. Vincular una tarea a un presupuesto de otro cliente se rechaza (`test/domain/task-catalog-links.test.ts`).
- **«Solo App» es una promesa del host, no un control** (igual que en la Parte 11): `corregir_sesion` y `anular_sesion` pasan por la misma autorización lo llame quien lo llame.
- **No comprobado:** con tokens reales de un Keycloak (el rol sale de `realm_access.roles`) ni con los widgets en un cliente real.

## Cierre de mes (D11)

> **Nota (2026-11-26, Parte 12):** el "Alcance real hoy" de esta sección (solo tareas) está superado: las sesiones también lo respetan (ver arriba). Se deja el texto original.

- **Qué hace.** Con el mes cerrado, nadie modifica tareas ni horas. Para corregir, Administración reabre el mes (sin tocar datos), el técnico propietario corrige lo suyo y Administración lo cierra de nuevo. Todo queda auditado.
- **De qué mes es una tarea.** El mes de una tarea es el de su `createdAt`, calculado en UTC, no el de hoy (nota 2026-11-26: desde el commit 6cb1a8a el mes se calcula en hora de Madrid, igual que el de las sesiones; el borde de `monthOf` ya no es UTC) (decisión L10 del registro de la parte). Crear usa el mes de «ahora». Lo fijan `test/domain/task-month-audit.test.ts` («el mes que cuenta es el de createdAt de la tarea, no el de hoy») y `monthOf` en `test/domain/period-service.test.ts` (borde de fin de mes por UTC).
- **Un mes sin fila está abierto** (`test/domain/period-service.test.ts`).
- **Qué se deniega y cómo.** `authorize` deniega cualquier escritura si no se le dice que el mes está abierto (`monthOpen`). El servicio responde con el error genérico `no_autorizado`; no hay un código nuevo. Leer e informar siguen permitidos con el mes cerrado (`test/security/permission-matrix.test.ts`, bloque «cierre de mes (D11)»).
- **Cerrar y reabrir son atómicos.** El cambio de estado y su registro de auditoría ocurren en una sola transacción (`setStateAudited`); si falla el registro, el mes no cambia (`test/domain/period-service.test.ts`, pruebas «S9»; `test/persistence/period-repository-contract.ts`, en memoria y en PostgreSQL).
- **Alcance real hoy.** Solo se aplica a tareas: todavía no existen horas ni cronómetros (Parte 12).

## Informe mensual en Excel (Parte 13)

Qué puede pedir cada rol con `generar_informe` y `descargar_informe`. Lo decide **solo** la función de autorización, a través del servicio de horas (la misma política que `consultar_horas`); las herramientas no comprueban roles. **El servicio de informes pregunta a la función de autorización con la acción `informe` antes de nada** (los técnicos no pueden pedir el informe) y deja el alcance al servicio de horas. Explicación: `docs/informe-mensual.md`.

| Qué pide | Técnico | Responsable | Administración | Dirección | Rol nulo |
| -------- | ------- | ----------- | -------------- | --------- | -------- |
| Su informe (`propio`) | **Deniega** (decisión 2026-11-27) | Sí | Sí | Sí, solo resumen salvo motivo | Deniega |
| El informe de su equipo (`equipo`) | Deniega | Sí, en las fechas en que cada técnico estuvo a su cargo | — | — | Deniega |
| El informe global | Deniega | Deniega | Sí | Solo resumen; con motivo auditado, el detalle | Deniega |
| Filtrar por técnico (alias), cliente o bloque | Deniega (no pide informes) | Dentro de su ámbito | Sí | Solo con motivo (el detalle) | Deniega |

Notas, con la evidencia (todas pruebas automáticas):

- **Decisión V5 D2 sobre el texto del plan.** El plan dice «Administración y Dirección, el global». Manda V5 D2: Dirección recibe solo el resumen (Registro vacío, sin alias) salvo que indique un motivo, que se audita. Si falla la auditoría, no hay detalle. `test/domain/monthly-report/report-scope-abuse.test.ts`, bloque «dirección (V5 D2)».
- **Técnico:** pedir el ámbito del equipo, el global o el alias de otro responde `no_autorizado`, sin revelar si el alias existe.
- **Responsable:** `propio` o `equipo`; sin indicarlo, el más estrecho. Solo ve a cada técnico desde la fecha a su cargo.
- **Solo lectura.** El informe no cambia ningún dato; por eso no depende de que el mes esté abierto. Un mes cerrado se puede pedir.
- **Scope OAuth:** ambas herramientas piden solo el scope de lectura.
- **Cada llamada vuelve a autorizar.** Un rol revocado entre dos llamadas deja de obtener el informe (`test/mcp/report-abuse.test.ts`).
- **«Solo App» (`descargar_informe`) es una promesa del host, no un control.**
- **No comprobado:** con tokens reales de un Keycloak, ni con los widgets en un cliente real.

## Resumen de tareas (cierre de la Parte 13)

`resumen_tareas` abre el widget «Resumen de tareas», de solo lectura: cuántas tareas hay pendientes y completadas, cuántas pendientes vencidas (fecha límite anterior a hoy, hora de Madrid) y el recuento por cliente, con las tareas sin cliente en su propia fila. **No lleva técnicos** (decisión D2): ni alias, ni `tecnico_id`, ni títulos.

| Acción | Técnico | Responsable | Administración | Dirección | Rol nulo |
| ------ | ------- | ----------- | -------------- | --------- | -------- |
| `resumen_tareas` | Deniega | Deniega | Sí, ámbito `resumen` | Sí, ámbito `resumen` | Deniega |

- Lo decide **solo** `authorize` (acción `resumen_tareas`); el servicio (`src/domain/task-summary.ts`) no comprueba roles por su cuenta. Pruebas: `test/security/permission-matrix.test.ts`, `test/domain/task-summary.test.ts` y `test/mcp/task-summary.test.ts`.
- El recuento lo hace una consulta de solo lectura que no devuelve propietarios ni títulos (`summarizeActive`, en memoria y en PostgreSQL con la misma batería de contrato).
- Al pulsar el nombre de un cliente, el widget enseña **dentro de él** las horas del mes (`consultar_horas`) y los presupuestos del cliente (`listar_presupuestos`), y al pulsar un presupuesto, sus horas. Son dos lecturas ya existentes y visibles para la App; cada una aplica su propia política (Dirección, solo resúmenes sin técnicos). El widget no escribe nada en el chat. Amenaza: AM-57 en `docs/amenazas.md`.

## Qué pasa al quitar un rol

El rol viaja en el token de acceso, y el servidor no consulta a Keycloak en cada petición. Por eso:

- Quitar un rol en Keycloak surte efecto **cuando caduca el token de acceso ya emitido: como máximo 5 minutos** (`accessTokenLifespan` = 300 segundos, decisión D-4).
- Si la persona se queda sin ningún rol conocido, o con dos, el servidor deniega todo (regla 3 de arriba).
- Los procedimientos y el detalle de la ventana están en `docs/caducidad-y-revocacion.md`.

## Roles en Keycloak

`deploy/keycloak/realm-mcp-app.json` (producción local) y `.devcontainer/keycloak/realm-mcp-app-dev.json` (desarrollo) definen los cuatro roles de realm, un mapper que escribe `realm_access.roles` solo en el token de acceso y en la introspección, y el rol `tecnico` para los dos usuarios ficticios. `test/deploy/realm-roles.test.ts` lo comprueba sobre los dos ficheros.

**Comprobado a mano el 2026-11-26, solo en el Keycloak de desarrollo:** el realm `mcp-app-dev` se importó con los cuatro roles y, con un usuario con `administracion`, el servidor deja entrar pero no crear tareas. **Comprobado el 2026-11-27 con un token real del Keycloak de desarrollo para cada rol** (`scripts/dev/inspeccionar-token.ts`): `realm_access.roles` trae el rol, `roleFromClaims` lo interpreta bien y el token no lleva correo ni nombre. **No comprobado todavía:** la retirada de un rol, el caso de dos roles en un token real, y la importación de los realms de producción local y de pruebas. El lector del token (`roleFromClaims`) está probado con tokens sintéticos; con esos otros realms, el comportamiento es una suposición razonable, no un hecho verificado.

## Todavía no existe

> **Nota (2026-11-26, Parte 12):** las filas sobre «Mi equipo», las herramientas de horas y cronómetros, la consulta de detalle de Dirección (`requestDetail`, ahora usada por `consultar_horas`) y `HoursUsage` están **superadas** por la Parte 12 (ver «Sesiones y horas (Parte 12)»). Siguen pendientes: los informes con ámbito por rol (Parte 13), la interfaz administrativa y el widget «Catálogos». Se deja la tabla original debajo.

Para que nadie dé por hecho algo que no está:

| Pendiente | Parte | Situación hoy |
| --------- | ----- | ------------- |
| Herramientas de equipo («Mi equipo») y widget | 12 según el plan (`mi_equipo`) | La Parte 11 **no** las entregó (su alcance fue catálogos, presupuestos e importación). La consulta por conjunto visible existe en el repositorio y está probada, pero ninguna herramienta MCP ni widget la usa. Un responsable no puede ver a su equipo desde la aplicación |
| Herramientas de horas, cronómetros e informes | 12 | No hay horas ni cronómetros. El cierre de mes solo afecta a tareas. Los informes con ámbito por rol no existen |
| Interfaz administrativa fuera del chat (usuarios, roles, asociaciones, cierre y reapertura de mes) | por decidir. **Actualización (2026-11-27):** las asociaciones ya tienen su comando, ver `docs/equipos.md`; usuarios y roles tienen el script `scripts/deploy/crear-usuarios-produccion.sh`; el cierre y la reapertura de mes siguen sin interfaz | `TeamRepository` (`src/domain/team.ts`) y `PeriodService` (`src/domain/period-service.ts`) existen y están probados, pero nada los llama desde fuera de las pruebas, salvo que `index.ts` usa `periodService.isOpenFor` para saber si un mes está abierto. Hoy no hay forma de cerrar un mes ni de dar de alta una asociación desde la aplicación |
| Consulta de detalle de Dirección | 12 o posterior (la Parte 11 no la entregó) | `requestDetail` (`src/domain/detail-access.ts`) existe y está probada, pero no hay herramienta que la use |
| Widget «Catálogos» | por decidir (propia parte o PR; decisión S8b de la Parte 11) | Las herramientas `gestionar_catalogo` y `gestionar_presupuestos` existen, pero son «solo App» y no hay widget que las llame: hoy nadie puede gestionar catálogos ni presupuestos desde la interfaz. Tampoco hay herramienta de lectura de subclientes, proyectos ni bloques |
| Horas y su efecto sobre catálogos y presupuestos | 12 | «Lo que tiene horas no se borra, se desactiva» está probado con un simulador de horas (`HoursUsage`). El servidor real **siempre responde «sin horas»** (`NO_HOURS_YET` en `src/persistence/create-persistence.ts`) hasta que la Parte 12 lo sustituya, así que hoy un presupuesto se puede borrar aunque debiera tener horas. Las tareas aún no llevan proyecto, así que «proyecto cerrado sin tareas nuevas» solo está probado como regla de dominio (S8d) |
| Importación de catálogos contra la base real | 11 (cierre) | El comando existe y está probado con ficheros sintéticos; ver `docs/importacion-catalogos.md` y la matriz de requisitos (XLS-001) para lo que sigue sin comprobar |
| Pruebas con un Keycloak real | 10 (cierre) | Comprobado en el Keycloak de desarrollo (2026-11-26); pendientes el contenido del token, la retirada de un rol y los realms de producción local y de pruebas (ver arriba) |
| Alias en el widget y nombre visible en el Excel | 11 a 13 | Fuera de esta parte |
| Plazo de conservación de `app.audit_changes` y obligaciones del RGPD | 10 | Borradores en `docs/privacidad/rgpd-parte-10.md`, sin responsable ni fecha asignados |
