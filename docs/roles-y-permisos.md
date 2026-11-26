# Roles y permisos

Parte 10. Responde al criterio de aceptación del plan: «Puedes explicar qué ve exactamente cada rol y por qué.»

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
| Ver tareas y horas, y pedir informes | Sí, ámbito `propio` | Deniega |
| Crear, corregir, borrar (lógico) y cronómetros | Sí, ámbito `propio`, solo con el mes abierto | Deniega |
| Catálogos (clientes, subclientes, proyectos, bloques) | Sí | Sí (`sin_propietario`) |
| Detalle por técnico, presupuestos, cerrar o reabrir mes, usuarios | Deniega | Deniega |

**Por qué (D8).** Las horas de una persona son suyas: solo el propio técnico las crea y las corrige, porque son la base de la facturación a clientes y deben poder atribuirse a quien las hizo. Nadie más escribe sobre ellas, ni siquiera un responsable.

**Dónde se impone.** `scopeFor` y `readScope` en `src/security/authorization.ts`; `test/security/permission-matrix.test.ts`; para las tareas existentes, `test/domain/task-access.test.ts` y `test/domain/task-month-audit.test.ts`.

### Responsable

| Acción | Sobre lo suyo | Sobre su equipo | Sobre lo ajeno |
| ------ | ------------- | --------------- | -------------- |
| Ver tareas y horas, y pedir informes | Sí, `propio` | Sí, ámbito `equipo`, solo en las fechas en que el técnico estuvo a su cargo | Deniega |
| Crear, corregir, borrar y cronómetros | Deniega | Deniega | Deniega |
| Catálogos | Sí | Sí | Sí |
| Detalle por técnico, presupuestos, cerrar o reabrir mes, usuarios | Deniega | Deniega | Deniega |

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
| Presupuestos: ver y gestionar | Sí |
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
| Presupuestos: ver | Sí. Gestionarlos, no |
| Catálogos | Sí |
| Cerrar o reabrir mes, usuarios | Deniega |

**Por qué (D2).** Dirección necesita la visión global, pero ver el trabajo de una persona concreta es una excepción que se justifica y se registra. Un motivo vacío o formado solo por espacios se trata como ausente.

**Dónde se impone.**

- `authorize` exige un motivo no vacío para `ver_detalle` (`src/security/authorization.ts`).
- `requestDetail` (`src/domain/detail-access.ts`) deja el rastro en la auditoría antes de conceder el detalle: si la auditoría falla, la consulta falla. El motivo admite como máximo 500 caracteres.
- Pruebas: `test/domain/detail-access.test.ts` (con motivo hay detalle y queda auditado; sin motivo, motivo vacío o de más de 500 caracteres, no; los demás roles no pueden; la entrada auditada no lleva tokens ni `subject`) y el bloque «detalle por técnico de Dirección (D2)» de `test/security/permission-matrix.test.ts`.
- A Dirección solo le llega el alias (`TEC-0001`), nunca nombres ni `tecnico_id` (CLAUDE.md, D1).

## «Mis tareas» frente a los ámbitos amplios

Las herramientas que existen hoy (`crear_tarea`, `listar_tareas`, `editar_tarea`, `completar_tarea`, `borrar_tarea`) son **«mis tareas»**. El servicio de tareas (`src/domain/task-service.ts`) siempre pregunta con `relation: "propio"` y siempre busca con `ownerId = actor.id`. Aunque la función devolviera un ámbito más amplio (`equipo`, `todos`, `resumen`), esas herramientas no lo usan. Lo fija `test/domain/task-month-audit.test.ts` («estas herramientas son "mis tareas": el ámbito amplio de la función no se usa»).

Consecuencia práctica: hoy un responsable, Administración o Dirección que llama a estas herramientas no ve ni cambia nada ajeno. Los ámbitos amplios llegarán con las herramientas de equipo (Parte 11) y de horas (Parte 12); ver «Todavía no existe».

Los roles distintos del técnico (y un token sin rol) reciben `no_autorizado` en las cuatro escrituras, y la tarea no cambia. Lo fija `test/mcp/write-abuse.test.ts` («los roles distintos del técnico no escriben por ninguna herramienta») y `test/domain/task-month-audit.test.ts` («los roles distintos del técnico no escriben tareas por ninguna operación», «sin rol tampoco se lee nada»).

## Cierre de mes (D11)

- **Qué hace.** Con el mes cerrado, nadie modifica tareas ni horas. Para corregir, Administración reabre el mes (sin tocar datos), el técnico propietario corrige lo suyo y Administración lo cierra de nuevo. Todo queda auditado.
- **De qué mes es una tarea.** El mes de una tarea es el de su `createdAt`, calculado en UTC, no el de hoy (decisión L10 del registro de la parte). Crear usa el mes de «ahora». Lo fijan `test/domain/task-month-audit.test.ts` («el mes que cuenta es el de createdAt de la tarea, no el de hoy») y `monthOf` en `test/domain/period-service.test.ts` (borde de fin de mes por UTC).
- **Un mes sin fila está abierto** (`test/domain/period-service.test.ts`).
- **Qué se deniega y cómo.** `authorize` deniega cualquier escritura si no se le dice que el mes está abierto (`monthOpen`). El servicio responde con el error genérico `no_autorizado`; no hay un código nuevo. Leer e informar siguen permitidos con el mes cerrado (`test/security/permission-matrix.test.ts`, bloque «cierre de mes (D11)»).
- **Cerrar y reabrir son atómicos.** El cambio de estado y su registro de auditoría ocurren en una sola transacción (`setStateAudited`); si falla el registro, el mes no cambia (`test/domain/period-service.test.ts`, pruebas «S9»; `test/persistence/period-repository-contract.ts`, en memoria y en PostgreSQL).
- **Alcance real hoy.** Solo se aplica a tareas: todavía no existen horas ni cronómetros (Parte 12).

## Qué pasa al quitar un rol

El rol viaja en el token de acceso, y el servidor no consulta a Keycloak en cada petición. Por eso:

- Quitar un rol en Keycloak surte efecto **cuando caduca el token de acceso ya emitido: como máximo 5 minutos** (`accessTokenLifespan` = 300 segundos, decisión D-4).
- Si la persona se queda sin ningún rol conocido, o con dos, el servidor deniega todo (regla 3 de arriba).
- Los procedimientos y el detalle de la ventana están en `docs/caducidad-y-revocacion.md`.

## Roles en Keycloak

`deploy/keycloak/realm-mcp-app.json` (producción local) y `.devcontainer/keycloak/realm-mcp-app-dev.json` (desarrollo) definen los cuatro roles de realm, un mapper que escribe `realm_access.roles` solo en el token de acceso y en la introspección, y el rol `tecnico` para los dos usuarios ficticios. `test/deploy/realm-roles.test.ts` lo comprueba sobre los dos ficheros.

**Comprobado a mano el 2026-11-26, solo en el Keycloak de desarrollo:** el realm `mcp-app-dev` se importó con los cuatro roles y, con un usuario con `administracion`, el servidor deja entrar pero no crear tareas. **No comprobado todavía:** el contenido de un token real (no se inspeccionó), la retirada de un rol, y la importación de los realms de producción local y de pruebas. El lector del token (`roleFromClaims`) está probado con tokens sintéticos; con esos otros realms, el comportamiento es una suposición razonable, no un hecho verificado.

## Todavía no existe

Para que nadie dé por hecho algo que no está:

| Pendiente | Parte | Situación hoy |
| --------- | ----- | ------------- |
| Herramientas de equipo («Mi equipo») y widget | 11 | La consulta por conjunto visible existe en el repositorio y está probada, pero ninguna herramienta MCP ni widget la usa. Un responsable no puede ver a su equipo desde la aplicación |
| Herramientas de horas, cronómetros e informes | 12 | No hay horas ni cronómetros. El cierre de mes solo afecta a tareas. Los informes con ámbito por rol no existen |
| Interfaz administrativa fuera del chat (usuarios, roles, asociaciones, cierre y reapertura de mes) | por decidir | `TeamRepository` (`src/domain/team.ts`) y `PeriodService` (`src/domain/period-service.ts`) existen y están probados, pero nada los llama desde fuera de las pruebas, salvo que `index.ts` usa `periodService.isOpenFor` para saber si un mes está abierto. Hoy no hay forma de cerrar un mes ni de dar de alta una asociación desde la aplicación |
| Consulta de detalle de Dirección | 11 o 12 | `requestDetail` (`src/domain/detail-access.ts`) existe y está probada, pero no hay herramienta que la use |
| Presupuestos | por decidir | La función ya decide quién los ve y quién los gestiona; no hay herramienta ni datos de presupuestos |
| Pruebas con un Keycloak real | 10 (cierre) | Comprobado en el Keycloak de desarrollo (2026-11-26); pendientes el contenido del token, la retirada de un rol y los realms de producción local y de pruebas (ver arriba) |
| Alias en el widget y nombre visible en el Excel | 11 a 13 | Fuera de esta parte |
| Plazo de conservación de `app.audit_changes` y obligaciones del RGPD | 10 | Borradores en `docs/privacidad/rgpd-parte-10.md`, sin responsable ni fecha asignados |
