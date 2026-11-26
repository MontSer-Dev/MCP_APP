# Arquitectura

**Origen (Plan V5, Parte 2):** «Redactar docs/arquitectura.md: componentes, flujos de datos y límites de confianza». Prompt: «componentes (host, widget, servidor mcp-use, dominio, persistencia, proveedor de identidad en la Etapa 3), flujos de datos y límites de confianza. Incluye un diagrama en Mermaid.» Ampliación: «el diseño de esta parte ya contempla el modelo de datos completo […] y una función de autorización centralizada».

**Estado:** diseño de la Parte 2, pendiente de revisión del responsable del proyecto. Se apoya en lo verificado en la Parte 1 (`docs/auditoria-mcp-use.md` y ADR-001).

**Datos:** solo sintéticos en las Etapas 1 a 3. Los datos reales entran en la Etapa 4, tras las puertas del Anexo V4.8.

## Idea central

Todo lo que llega al servidor se trata como no fiable: peticiones, argumentos, texto de las tareas y lo que decide el modelo. La seguridad de negocio vive en el servidor, en tres piezas propias:

1. **Validación** con esquemas Zod en la entrada.
2. **Identidad**, que sale solo del token validado.
3. **Autorización**, centralizada en una función que deniega por defecto.

Ni mcp-use ni el host sustituyen a ninguna de las tres. La Parte 1 lo demostró: la visibilidad «solo App» la aplica el host, `_meta` llega al host junto con todo lo demás, y sin configuración no se valida el Origin.

## Componentes

| Componente | Qué es | Quién lo controla | Confianza |
| ---------- | ------ | ----------------- | --------- |
| Persona usuaria | Técnico (Etapas 1 a 3: cualquier usuario de prueba) | — | Su intención es legítima, pero su texto se trata como dato |
| Host | Claude web, Claude Desktop o ChatGPT: chat, modelo y marco del widget | Proveedor del host | No controlado: cumple o no la especificación MCP Apps |
| Modelo | El LLM que decide qué herramienta llamar | Proveedor de IA | No fiable: puede equivocarse o ser manipulado por inyección |
| Otros servidores MCP | Servidores que la persona conecta al mismo host | Terceros | No fiables |
| Widget «Lista de tareas» | HTML y JavaScript servido como recurso `ui://`, ejecutado por el host en un marco aislado | Nosotros (código); el host (ejecución) | Su código es nuestro; lo que envía se valida igual que cualquier petición |
| Servidor MCP (mcp-use) | Transporte HTTP sin estado, registro de herramientas y recursos | Nosotros, con mcp-use 2.12.3 (ADR-001) | Frontera de entrada |
| Capa de seguridad | Validación de Origin y Host, verificación del token, función de autorización y auditoría | Nosotros | Pieza de confianza |
| Dominio | Reglas de las tareas (y de horas en la Etapa 4). No importa nada de mcp-use | Nosotros | De confianza |
| Persistencia | Repositorios con consultas parametrizadas sobre PostgreSQL | Nosotros | De confianza |
| PostgreSQL | Base de datos con un rol por servicio (D6) | Nosotros | De confianza, con privilegio mínimo |
| Proveedor de identidad (Etapa 3) | Keycloak: emite y firma los tokens | Nosotros (configuración), en su propia base de datos | Fiable para firmar; el servidor verifica cada token |
| Servicio de identidad (Etapa 4) | Resuelve emisor y `subject` a `tecnico_id`; único que lee el almacén de correspondencias | Nosotros | De confianza, aislado |

## Diagrama

Cada recuadro con borde es una zona de confianza; las flechas que cruzan un borde cruzan un límite de confianza (LC).

```mermaid
flowchart LR
  subgraph Z1["Zona no controlada: host"]
    U["Persona usuaria"]
    M["Modelo (LLM)"]
    W["Widget en marco aislado"]
    O["Otros servidores MCP"]
  end
  subgraph Z2["Servidor (zona de confianza)"]
    T["Transporte MCP<br/>mcp-use"]
    S["Capa de seguridad<br/>Origin/Host, token, Zod,<br/>autorizar(), auditoría"]
    D["Dominio<br/>sin mcp-use"]
    P["Persistencia<br/>consultas parametrizadas"]
  end
  subgraph Z3["Datos"]
    DB[("PostgreSQL<br/>rol de la aplicación")]
    IDS[("Almacén de identidad<br/>Etapa 4, rol propio")]
  end
  subgraph Z4["Identidad (Etapa 3)"]
    K["Keycloak<br/>emite y firma tokens"]
  end

  U -- "LC1: mensajes" --> M
  M -- "LC2: tools/call" --> T
  W -- "LC2: tools/call del widget" --> T
  O -. "LC6: texto que llega al modelo" .-> M
  T --> S
  S --> D
  D --> P
  P -- "LC4" --> DB
  S -- "LC5: claves públicas (JWKS)" --> K
  S -. "LC7: solo el servicio de identidad" .-> IDS
  T -- "LC3: resultados y recurso ui://" --> W
  T -- "LC3: resultados" --> M
```

## Límites de confianza

| LC | Dónde | Qué cruza | Qué se hace al cruzar | Parte |
| -- | ----- | --------- | --------------------- | ----- |
| LC1 | Persona y otros servidores → modelo | Mensajes y texto de herramientas | Fuera de nuestro control. Por eso el modelo nunca decide sobre permisos | — |
| LC2 | Host (modelo o widget) → servidor | Peticiones HTTP con `tools/call` | Validar Origin con orígenes exactos y Host (middleware propio, H1); verificar el token (firma, `iss`, `exp`, `aud`; identidad desde `sub`); validar argumentos con Zod estrictos (se rechazan campos desconocidos, también cualquier identificador de usuario); límites de tamaño y frecuencia | 3, 4, 6, 7 |
| LC3 | Servidor → modelo y widget | Resultados de herramientas y recurso `ui://` | Solo campos autorizados (D1): `content`, `structuredContent` y `_meta` llegan juntos al host (H9), así que ninguno es confidencial. El widget escapa todo el texto; CSP sin dominios externos | 4, 5 |
| LC4 | Persistencia → PostgreSQL | Consultas SQL | Consultas parametrizadas; filtro por propietario dentro de la consulta, nunca después de cargar; rol de la aplicación con privilegio mínimo | 3 |
| LC5 | Servidor → Keycloak | Claves públicas y metadatos del emisor | Emisor y algoritmos fijados (`algorithms`, H3); el servidor nunca guarda tokens | 7 |
| LC6 | Otros servidores MCP → modelo | Texto o instrucciones de terceros | Fuera de nuestro control (MCP-001). Mitigación indirecta: el modelo no puede editar ni borrar, y toda llamada pasa por la autorización | 2, 5, 9 |
| LC7 | Servidor → almacén de identidad (Etapa 4) | Emisor y `subject` | Solo el rol del servicio de identidad lo lee; el rol de la aplicación no puede (D6) | 10 |

## Flujos de datos

**F1. El modelo lista tareas (`listar_tareas`, Etapa 1).**

1. El modelo llama a `listar_tareas` con filtros opcionales (estado, prioridad).
2. El servidor valida la petición (LC2) y obtiene el propietario del contexto autenticado. En local, antes de la Etapa 3, es un valor fijo.
3. `autorizar({ sujeto, accion: "leer", recurso: "tareas" })` devuelve el filtro de propietario.
4. La persistencia consulta con ese filtro (LC4).
5. El resultado sale con los campos autorizados (D1) y un tope de registros, y abre el widget (LC3).

**F2. El modelo crea o completa una tarea (`crear_tarea`, `completar_tarea`, Etapa 2).** Igual que F1, con la acción de escritura. El dominio aplica los límites (título de 1 a 120 caracteres, 500 tareas por usuario) y se escribe una entrada de auditoría (Parte 6).

**F3. La persona edita o borra desde el widget (`editar_tarea`, `borrar_tarea`, solo App).**

1. El widget llama a la herramienta a través del host (LC2).
2. El servidor no puede saber si la llamada viene del widget o del modelo: `visibility: ["app"]` es una promesa del host (H2), y el `clientInfo` se declara sin comprobar (MCP-001). Así que el servidor aplica las mismas validaciones y la misma autorización.
3. Para borrar, la confirmación del widget no basta como prueba de intención (refuerzo V3). Se propone la autorización temporal del Anexo V4.3:
   - una primera llamada pide la confirmación, y el servidor emite un permiso de un solo uso vinculado a usuario, tarea y caducidad;
   - la segunda llamada lo presenta, y el servidor lo consume con comprobación transaccional.

   La forma exacta se decide en los contratos (T4) y en el modelo de amenazas (T2).

**F4. Autenticación (Etapa 3).**

1. Sin token, el servidor responde 401 con la dirección de sus metadatos de recurso protegido.
2. El host obtiene un token de Keycloak.
3. El servidor verifica cada token (LC5) y resuelve la identidad interna a partir del emisor y el `subject`. En la Etapa 4 lo hace el servicio de identidad (LC7).

## Capas y dependencias

```mermaid
flowchart TB
  MCP["src/mcp<br/>herramientas, contratos Zod, recursos"] --> SEC["src/security<br/>autorizar(), Origin/Host, auditoría"]
  MCP --> DOM["src/domain<br/>reglas; sin mcp-use"]
  SEC --> DOM
  PER["src/persistence<br/>repositorios PostgreSQL"] --> DOM
```

- El dominio define las reglas y las interfaces de los repositorios (puertos); no depende de nadie.
- La persistencia implementa esas interfaces.
- `src/mcp` traduce entre el protocolo y el dominio: valida con Zod, llama a `autorizar()` y da forma a la respuesta.
- La estructura de carpetas está en la sección siguiente.

## Estructura de carpetas

**Origen:** «Proponer la estructura de carpetas: src/dominio, src/persistencia, src/mcp, src/seguridad, el widget y tests»; prompt: «explica qué va en cada una y por qué». Los nombres van en inglés por decisión del responsable (Parte 2, L2): `src/domain`, `src/persistence` y `src/security` en lugar de `src/dominio`, `src/persistencia` y `src/seguridad`, por coherencia con el código existente. Comentarios, documentos y decisiones siguen en español.

```text
index.ts                 Punto de entrada: crea el servidor y conecta las piezas (sin lógica)
src/
  domain/                Reglas de negocio: tarea (y en la Etapa 4, horas, catálogos, periodos)
  persistence/           Repositorios: PostgreSQL y una versión en memoria para pruebas
  mcp/                   Herramientas MCP: contratos Zod, registro y traducción protocolo ↔ dominio
  security/              autorizar(), Origin/Host, auditoría, catálogo de herramientas, filtro de npm audit
  privacy/               Comprobaciones de datos sintéticos y de telemetría (Parte 0)
  config/                Configuración validada al arrancar e identidad del servidor
test/                    Todas las pruebas, con la misma estructura que src/
  domain/ persistence/ mcp/ security/ privacy/ config/   Pruebas de cada carpeta de src/
  characterization/      Pruebas de caracterización de dependencias (Parte 1: mcp-use)
views/                   Widgets (mcp-use los busca aquí): views/task-list/ en la Parte 4
migrations/              Migraciones de PostgreSQL, en el formato que elija el ADR-002 (Parte 3)
docs/  odd/  scripts/  .github/   Documentación, documentos ODD, utilidades de desarrollo y CI
```

| Carpeta | Qué va | Por qué |
| ------- | ------ | ------- |
| `src/domain/` | Entidades y reglas (título de 1 a 120, prioridades, 500 tareas, borrado lógico), errores de dominio e **interfaces de los repositorios** (puertos) | Es lo más valioso y lo que más se prueba. **No importa nada de mcp-use** (CLAUDE.md), ni de PostgreSQL, ni de Zod: si mañana cambia el framework, las reglas no se tocan. Las reglas se comprueban aquí aunque Zod ya las valide en la entrada (defensa en profundidad) |
| `src/persistence/` | Implementaciones de los puertos: PostgreSQL con consultas parametrizadas, y en memoria para pruebas rápidas | La Parte 3 exige que «todas las pruebas del repositorio pasan contra memoria y contra PostgreSQL»: dos implementaciones del mismo puerto. El filtro por propietario vive en las consultas (LC4) |
| `src/mcp/` | `contracts.ts` (hecho en T4); el registro de herramientas con la regla de nombres no repetidos (AM-17); la traducción entre el contrato y el dominio; la conexión con la vista | Es el borde del protocolo (LC2 y LC3): valida, llama a `autorizar()` y da forma a la respuesta. Ninguna regla de negocio vive aquí |
| `src/security/` | `autorizar()`; middleware de Origin y Host (Parte 6); auditoría; permisos temporales (AM-11); catálogo revisado y filtro de `npm audit`, que ya existen | Todo lo que decide quién puede qué, en un solo sitio: «ninguna herramienta comprueba permisos por su cuenta» |
| `src/privacy/`, `src/config/` | Ya existen desde la Parte 0; `config/` sumará la configuración validada al arrancar (Parte 6, prueba 1) | Se mantienen donde están |
| `test/` | Todas las pruebas, en la misma ruta relativa que el código que prueban (`src/domain/tarea.ts` → `test/domain/tarea.test.ts`); `test/characterization/` para las pruebas de dependencias de terceros | Decisión del responsable (L11): `src/` queda solo con el código del producto, y excluir las pruebas (por ejemplo en la imagen Docker) es ignorar una carpeta. La construcción de producción ya no las incluía: `mcp-use build` empaqueta solo lo que se usa desde `index.ts` |
| `views/` | El widget «Lista de tareas» (Parte 4) y, en la Etapa 4, «Mi trabajo», «Mi equipo», «Catálogos» y «Periodos» | Es la carpeta donde mcp-use busca las vistas para construirlas y servirlas como `ui://` (Parte 1, H2) |
| `migrations/` | Migraciones versionadas de la base de datos | Fuera de `src/` porque las ejecuta la herramienta de migraciones, no la aplicación |

**Pruebas:** en `test/`, replicando la estructura de `src/`. Al mover o renombrar un fichero de `src/`, se mueve también su prueba. Las que necesitan PostgreSQL llevan el sufijo `.integration.test.ts`, para poder separarlas si hiciera falta.

**Regla de dependencias, comprobada con una prueba.** «El dominio no importa nada de mcp-use» no se deja a la disciplina. En la Parte 3, una prueba (en `test/domain/`) recorre `src/domain/` y falla si algún fichero importa `mcp-use`, `@modelcontextprotocol/*`, el cliente de PostgreSQL o `src/mcp`, `src/persistence` o `src/security`. Es el mismo enfoque que el barrido de datos sintéticos de la Parte 0.

## Función de autorización centralizada

Interfaz (Anexo V4.3): `autorizar({ sujeto, accion, recurso, finalidad_aprobada, detalle, contexto_servidor })`.

**Cómo es en el código desde la Parte 10** (la interfaz del Anexo V4.3 es la referencia de diseño; esto es lo implementado):

- **Puerto, en el dominio:** `src/domain/authorization.ts` define `AccessRequest` (`role`, `action`, `relation`, `monthOpen`, `reason`), `AccessDecision` (permitido con un `Scope`, o denegado) y el tipo `Authorize` que se inyecta en los servicios. El dominio no importa la política.
- **Política, en seguridad:** `src/security/authorization.ts` exporta `authorize`, la única función que decide. Cuatro roles (`tecnico`, `responsable`, `administracion`, `direccion`), acciones y tres relaciones con el dato (`propio`, `equipo`, `ajeno`). Deniega un rol desconocido o `null`, una relación o acción desconocida y toda combinación no prevista. Prueba: `test/security/permission-matrix.test.ts`.
- **El rol viene del token:** `roleFromClaims` (`src/auth/caller-role.ts`) lo lee de `realm_access.roles` del token ya verificado y lo pone en el contexto autenticado en `src/auth/oauth-provider.ts`. Sin rol conocido o con más de uno, es `null` y se deniega. Origen y motivos: `docs/adr/005-origen-del-rol-y-de-la-jerarquia.md`. Explicación por rol: `docs/roles-y-permisos.md`.
- **Conjunto visible en la consulta:** la decisión devuelve un ámbito (`Scope`); `visibleWindows` (`src/domain/team.ts`) lo convierte en ventanas por propietario y fechas, y el repositorio las aplica dentro de la consulta (`findActiveVisibleById` y `findActiveVisible`, `src/domain/task-repository.ts`). Lo ajeno responde «no encontrada». Pruebas: `test/domain/team-visibility.test.ts` y el bloque «conjunto visible» de `test/persistence/task-repository-contract.ts`. Hoy solo lo usan las pruebas: las herramientas existentes son «mis tareas» (`ownerId = actor.id`) y los ámbitos amplios llegan con las Partes 11 y 12.
- **Cierre de mes (D11):** las escrituras de tareas piden a `authorize` con `monthOpen`; el mes de una tarea es el de su `createdAt` (UTC) y, con el mes cerrado, se deniega con `no_autorizado` (`src/domain/task-service.ts`, `src/domain/period-service.ts`).
- **Auditoría de cambios en una sola transacción (S9):** editar, completar y borrar una tarea, y cerrar o reabrir un mes, guardan el cambio y su registro en `app.audit_changes` (valor anterior y nuevo) en UNA transacción: `TaskRepository.updateAudited` y `PeriodRepository.setStateAudited`. Si falla cualquiera de los dos, no se aplica ninguno y el error se propaga; si el cambio no afecta a ninguna fila, se revierte sin registrar. Con persistencia en memoria el comportamiento es el mismo. La tabla es de solo inserción (`migrations/app/006-roles-hierarchy-periods-audit.sql`). Pruebas: `test/domain/task-month-audit.test.ts` y `test/domain/period-service.test.ts` (bloques «S9»), y los contratos `test/persistence/task-repository-contract.ts` y `test/persistence/period-repository-contract.ts`, que se ejecutan en memoria y en PostgreSQL.

**Reglas de diseño (CLAUDE.md y V4.3):**

- **Única:** ninguna herramienta comprueba permisos por su cuenta.
- **Deniega por defecto:** «si la función no lo permite expresamente, se deniega».
- **Los datos los aporta el servidor:** identidad, roles, pertenencia e historial salen del servidor, nunca de argumentos ni del widget. La finalidad que pida el modelo no acredita nada.
- **Filtra en la consulta:** devuelve un filtro que la persistencia aplica dentro de la consulta, en lugar de cargar todo y descartar después.
- **Error opaco:** ante un recurso ajeno responde «no encontrada», sin revelar que existe.
- **Permisos temporales:** emite autorizaciones de un solo uso para las operaciones sensibles (borrado; en la Etapa 4, cierre de mes, correcciones y exportaciones).

**Política por etapa:**

| Etapa | Política |
| ----- | -------- |
| 1 a 3 | Cada usuario solo accede a sus propias tareas |
| 4, lectura | El técnico ve lo suyo; el responsable, lo suyo y lo de sus técnicos en las fechas en que estuvieron a su cargo; Administración, todo; Dirección, resúmenes, y el detalle por técnico indicando el motivo, que queda auditado |
| 4, escritura | Tareas y horas: solo el propio técnico, sobre lo suyo (D8). Presupuestos: solo Administración (D10). Clientes, subclientes, proyectos y bloques: cualquier rol, solo desde el widget (D9, D12). Cierre y reapertura de mes: Administración (D11). Usuarios, roles y asociaciones: fuera del chat (D15) |

La Etapa 4 añade reglas y pruebas a la misma función; no cambia su interfaz. La Parte 10 ya añadió la política de los cuatro roles (lectura y escritura de tareas, cierre de mes, presupuestos y detalle de Dirección); quedan para las Partes 11 y 12 las herramientas que usarán los ámbitos amplios.

## Modelo de datos

**Etapas 1 a 3: tarea.**

| Campo | Tipo | Reglas |
| ----- | ---- | ------ |
| `id` | UUID | Lo genera el servidor |
| `propietario` | UUID | Identificador interno del usuario, resuelto en el servidor; nunca el token ni el `subject`. En local, un valor fijo |
| `titulo` | Texto | Obligatorio, de 1 a 120 caracteres |
| `descripcion` | Texto | Opcional, máximo 1000 caracteres; sin datos personales de terceros (el widget lo recuerda) |
| `prioridad` | Lista cerrada | `baja`, `media` o `alta` |
| `estado` | Lista cerrada | `pendiente` o `completada` |
| `fecha_limite` | Fecha | Opcional, `AAAA-MM-DD` |
| `creada_en`, `actualizada_en` | Fecha y hora | Las pone el servidor |

Máximo 500 tareas por usuario. El campo `propietario` existe desde el primer día para no rehacer la base de datos en la Etapa 3.

**Etapa 4: 11 entidades.** Las horas cuelgan de las tareas, y cada tarea es de un técnico.

```mermaid
erDiagram
  CLIENTE ||--o{ SUBCLIENTE : "tiene"
  CLIENTE |o--o{ PROYECTO : "opcional"
  CLIENTE ||--o{ PRESUPUESTO : "tiene"
  PROYECTO |o--o{ PRESUPUESTO : "opcional"
  CLIENTE ||--o{ TAREA : "imputa a"
  SUBCLIENTE |o--o{ TAREA : "opcional"
  PROYECTO |o--o{ TAREA : "opcional"
  PRESUPUESTO |o--o{ TAREA : "opcional"
  BLOQUE ||--o{ TAREA : "tipo"
  TECNICO ||--o{ TAREA : "es de"
  TAREA ||--o{ SESION_TIEMPO : "recibe"
  PERIODO_MENSUAL ||--o{ SESION_TIEMPO : "contiene"
  TECNICO ||--o{ ASIGNACION : "a cargo de (desde/hasta)"
  IDENTIDAD ||--|| TECNICO : "resuelve"
```

| Entidad | Contenido | Reglas clave |
| ------- | --------- | ------------ |
| Cliente | Nombre único; activo o no | Con horas no se borra, se desactiva (D12) |
| Subcliente | Siempre de un cliente | Solo se usa con su cliente |
| Proyecto | Abierto o cerrado; cliente opcional | Cerrado: no admite tareas nuevas |
| Presupuesto | Número único, de un cliente | Solo Administración (D10) |
| Bloque | Por departamento; activo o desactivado | Tipo de trabajo de la tarea |
| Tarea | De un técnico; cliente, subcliente, presupuesto, proyecto | No mezcla entidades de clientes distintos |
| Sesión de tiempo | Inicio y fin reales; reparto calculado; anulación lógica | Pieza central: de ella salen las horas y el informe |
| Periodo mensual | Abierto o cerrado; reapertura auditada | Mes cerrado: nadie modifica (D11) |
| Técnico | `tecnico_id`, alias, nombre visible, rol | En el chat solo circula el alias (D5) |
| Asignación | Técnico → responsable, desde y hasta | Un técnico tiene un responsable; el historial decide qué ve cada responsable |
| Identidad | Emisor y `subject` | Almacén restringido: solo el servicio de identidad (D6) |

**Roles de PostgreSQL (D6, ya creados en la Parte 0):**

- el rol de la aplicación no puede leer el almacén de identidad;
- el servicio de identidad tiene su propio rol;
- Keycloak usa su propia base de datos y su propio rol.

## Catálogos e importación (Parte 11)

Esta sección describe lo que **existe y está probado** al cerrar la Parte 11. Cada afirmación cita el fichero o la prueba que la fija.

**Entidades.** Cliente (nombre único), subcliente (de un cliente que no cambia nunca), proyecto (abierto o cerrado, cliente opcional), bloque (departamento + nombre) y presupuesto (número único, cliente obligatorio, proyecto opcional del mismo cliente; un proyecto puede tener varios). Definidas en `src/domain/catalog/entities.ts`; reglas puras en `src/domain/catalog/rules.ts` (`test/domain/catalog/entities-rules.test.ts`). El dominio no importa nada de mcp-use.

**Nombre normalizado.** `normalizeName` (`src/domain/normalize.ts`) quita mayúsculas, acentos, espacios sobrantes y caracteres invisibles (ancho cero, BOM, controles de dirección). Se calcula siempre en el dominio, se guarda en una columna (`normalized_name`, sin extensiones de PostgreSQL) y **solo sirve para buscar y comparar**: lo que se muestra es el nombre original. Prueba: `test/domain/normalize.test.ts`.

**Aviso de duplicado con confirmación.** Un nombre exacto repetido en su ámbito se rechaza; uno que solo es «parecido» (misma forma normalizada, por ejemplo «ESPAÑA» y «espana», o un nombre con un carácter invisible) no se crea: el servicio devuelve `posible_duplicado` con los parecidos, y solo se crea si se repite con `confirmDuplicate: true` (`src/domain/catalog/catalog-service.ts`; `test/domain/catalog/catalog-service.test.ts`, bloque «duplicados»). En la base, el nombre exacto es único (restricciones `UNIQUE`) y la forma normalizada **no** lo es: lo decide el servicio, no la base (`test/persistence/catalog-schema.integration.test.ts`, «la forma normalizada NO es única a nivel de base de datos»). Aviso y confirmación son dos llamadas, no una transacción; lo atómico es la unicidad exacta.

**Desactivar en lugar de borrar (D12).** Los catálogos no tienen operación de borrado: solo desactivar y reactivar. Lo desactivado deja de ofrecerse (`buscar_clientes` solo devuelve activos) pero se sigue leyendo por identificador, para que los informes antiguos lo muestren (`test/domain/catalog/catalog-service.test.ts`, bloque «desactivar en lugar de borrar»). Desactivar un cliente no desactiva en cascada sus subclientes, proyectos ni presupuestos. Cerrar un proyecto tampoco borra nada.

**Presupuestos con borrado lógico (D10).** «Borrar» un presupuesto marca `deleted_at`; la fila no se elimina. Motivos: el rol de la aplicación no tiene `DELETE` en ninguna tabla (migraciones 004 y 005) y concedérselo debilitaría esa defensa; además el borrado lógico conserva el historial para la auditoría y para las horas de la Parte 12. El número de un presupuesto borrado se puede volver a usar (índice único parcial). Decisión aprobada por el responsable (L7). Pruebas: `test/persistence/postgres-catalog-repository.integration.test.ts` («un presupuesto borrado desaparece de las lecturas y su número se puede volver a usar») y `test/persistence/catalog-schema.integration.test.ts` («la aplicación NO puede borrar de ninguna de las cinco tablas (42501)»).

**Cambio y auditoría, una sola transacción.** Cada escritura del repositorio recibe el evento de auditoría y guarda el cambio y su fila en `app.audit_changes` a la vez; si falla uno, no queda ninguno (`src/domain/catalog/catalog-repository.ts`; `src/persistence/postgres-catalog-repository.ts` con `inTransaction`). Lo fija el contrato `test/persistence/catalog-repository-contract.ts` (bloque «cada cambio y su auditoría son una sola operación»), que se ejecuta en memoria y en PostgreSQL de pruebas.

**Tablas nuevas (migración 009, `migrations/app/009-catalogs-and-budgets.sql`).**

| Tabla | Contenido | Restricciones que impone la base |
| ----- | --------- | -------------------------------- |
| `app.clients` | Nombre, forma normalizada, activo | Nombre exacto único |
| `app.subclients` | De un cliente | Nombre único dentro del cliente; disparador que impide cambiar el cliente |
| `app.projects` | Abierto o cerrado; cliente opcional | Nombre exacto único; `UNIQUE (id, client_id)` para vincular presupuestos |
| `app.blocks` | Departamento y nombre | Nombre único dentro del departamento |
| `app.budgets` | Número, cliente, proyecto opcional, estado, `deleted_at` | Número normalizado único entre los no borrados; clave ajena `(project_id, client_id)` que obliga a que presupuesto y proyecto sean del mismo cliente (un proyecto sin cliente no se puede vincular) |

La migración también amplía los `CHECK` de `app.audit_changes` con las acciones `crear`, `editar`, `desactivar` y `reactivar` y los recursos `cliente`, `subcliente`, `proyecto`, `bloque` y `presupuesto`. No toca datos existentes. Pruebas: `test/persistence/catalog-schema.integration.test.ts`. El rol de la aplicación solo tiene `INSERT`, `SELECT` y `UPDATE` en las cinco tablas.

**Importación fuera del servidor.** No hay ruta HTTP ni herramienta MCP que reciba ficheros: la carga del Excel actual es un comando local (`src/import/main.ts`, `npm run importar:catalogos`), o el servicio `importar` del perfil `operaciones` de `deploy/docker-compose.yml`, con el rol de la aplicación, usuario sin privilegios, sistema de ficheros de solo lectura, sin capacidades y la carpeta del fichero montada en solo lectura (`test/deploy/importacion.test.ts`). El núcleo (`src/import/plan.ts`, `cell.ts`, `report.ts`) no usa biblioteca ni base de datos; el lector (`src/import/read-workbook.ts`) usa `read-excel-file` 9.3.15 con tope de 5 MB, solo `.xlsx` con cabecera `PK`, y topes de filas y columnas. Ejecuta en seco por defecto; solo aplica con la huella SHA-256 del fichero revisado, de forma idempotente y con un actor de sistema fijo con rol `administracion` que queda en la auditoría (`src/import/apply.ts`). Procedimiento para la persona responsable: `docs/importacion-catalogos.md`. Amenazas y controles: `docs/amenazas.md`, AM-30 a AM-37.

**Todavía no comprobado.** La ejecución real del comando contra PostgreSQL, el servicio `importar` de Docker (el perfil `operaciones` no se ha levantado) y un Excel real de Administración; ver la matriz de requisitos (XLS-001). Las horas no existen: el puerto `HoursUsage` lo simula la prueba y el servidor real siempre responde «sin horas» hasta la Parte 12 (`src/persistence/create-persistence.ts`).

> **Nota (2026-11-26, Parte 12):** la última frase de «Todavía no comprobado», arriba («las horas no existen… el servidor real siempre responde "sin horas"»), ya no es cierta: `createPersistence` usa ahora `PostgresHoursUsage` (o `InMemoryHoursUsage`), que consultan las sesiones reales. Se deja el texto original.

## Sesiones, horas y cronómetros (Parte 12)

Esta sección describe lo que **existe y tiene pruebas automáticas** al cerrar el desarrollo de la Parte 12. Explicación del cálculo con ejemplos: `docs/horas-y-reparto.md`. Valoración de datos personales: `docs/privacidad/horas-parte-12.md`.

**Módulos nuevos.** El dominio no importa nada de mcp-use, de PostgreSQL ni de Zod.

| Módulo | Qué contiene |
| ------ | ------------ |
| `src/domain/time/` | `allocation.ts` (reparto del tiempo, función pura), `rounding.ts` (resto mayor), `madrid-time.ts` (día y mes de Madrid, partir por días), `session-review.ts` (marca de más de 10 h) |
| `src/domain/sessions/` | `session.ts` (entidad y límite de 2), `session-service.ts` (iniciar, parar, corregir, anular), `session-repository.ts` (puerto), `session-change-record.ts` (antes y después de la auditoría) |
| `src/domain/hours/` | `hours-service.ts` (`myDay`, `query`, `teamWeek`), `hours-types.ts`, `hours-ports.ts` (alias y directorio de técnicos) |
| `src/mcp/` | `session-contracts.ts`, `hours-contracts.ts` y las siete herramientas en `src/mcp/tools/` (`start-task`, `stop-task`, `correct-session`, `cancel-session`, `query-hours`, `my-work`, `my-team`) con sus proyecciones (`session-projection.ts`, `hours-projection.ts`) |
| `src/persistence/` | `postgres-session-repository.ts` y `in-memory-session-repository.ts`, `postgres-hours-usage.ts` y `in-memory-hours-usage.ts` (HoursUsage y directorio de técnicos), `postgres-alias-directory.ts` y `in-memory-alias-directory.ts` |
| `views/mi-trabajo/`, `views/mi-equipo/` | Los dos widgets (React) |

**Flujo de iniciar una tarea.** La herramienta valida la entrada con Zod (solo `tarea_id`) → toma el actor del contexto autenticado → el servicio de sesiones pregunta a `authorize` (acción `crear`, relación `propio`) → comprueba que la tarea es del técnico y no está borrada → pone la hora con el reloj del servidor → comprueba que el mes de esa fecha está abierto → el repositorio, en una transacción con un cerrojo por técnico, devuelve la sesión existente si la tarea ya estaba en marcha, rechaza si ya hay dos abiertas, o inserta. El envoltorio `audited` deja una entrada de auditoría de la herramienta.

**Flujo de consultar horas.** La herramienta toma el actor → el servicio de horas pregunta a `authorize` con la acción `ver` y decide el ámbito (propio, equipo, todos, resumen) → carga las sesiones de cada técnico del ámbito en el rango → las parte por días de Madrid → reparte (`allocateTime`) **por técnico** → filtra por la ventana de visibilidad del responsable (se aplica al inicio de la sesión) → redondea con el resto mayor → devuelve solo campos autorizados (alias, horas, identificadores de catálogo). Nada del reparto se guarda.

**Auditoría.** `audited` lee ahora, como recurso de la entrada de auditoría de herramientas, el campo `id`, `sesion_id` o `tarea_id` de los argumentos, y `sesion` entre lo creado (`src/mcp/audited-tool.ts`). Las correcciones y anulaciones escriben además en `app.audit_changes`, con el recurso `sesion`, en la misma transacción que el cambio (`src/domain/sessions/session-change-record.ts`).

**Migración 010 (`migrations/app/010-work-sessions.sql`, aprobada por el responsable el 2026-11-26).** No toca datos existentes ni borra nada.

1. **Tareas ampliadas.** Columnas opcionales `client_id`, `subclient_id`, `budget_id`, `project_id` y `block_id`, con claves ajenas. Dos restricciones únicas nuevas, `subclients (id, client_id)` y `budgets (id, client_id)`, permiten claves ajenas compuestas: un subcliente solo con su cliente y un presupuesto solo del mismo cliente. Dos `CHECK` exigen cliente si hay subcliente o presupuesto.
2. **Tabla `app.work_sessions`.**

| Columna | Contenido | Restricciones que impone la base |
| ------- | --------- | -------------------------------- |
| `id` | UUID de la sesión | Clave primaria |
| `task_id` | Tarea | Clave ajena a `app.tasks` |
| `owner_id` | Técnico propietario | — (la pertenencia la aplica el repositorio en cada consulta) |
| `started_at`, `ended_at` | Inicio y fin reales, UTC (`timestamptz`); el fin es nulo mientras corre | `CHECK` fin posterior al inicio |
| `created_at`, `updated_at`, `deleted_at` | Fechas técnicas; `deleted_at` es el borrado lógico | — |

Un índice único parcial (`work_sessions_one_open_per_task`) impide dos sesiones abiertas de una misma tarea; un índice por `(owner_id, started_at, id)` acelera las consultas por técnico. El **máximo de 2 abiertas por técnico no lo expresa un índice**: lo aplica el repositorio dentro de una transacción con el cerrojo asesor por técnico (mismo patrón que el límite de tareas de la migración 007).

3. **Auditoría.** El `CHECK` de `app.audit_changes` admite el recurso `sesion`.

**Roles de PostgreSQL.** Se espera que la aplicación siga usando su rol sin `DELETE` (por eso la anulación es lógica); la prueba que lo comprueba para las cinco tablas del catálogo no cubre `work_sessions`, y las pruebas contra PostgreSQL de sesiones, horas y la migración 010 pasaron el 2026-11-26 en la base del contenedor de desarrollo (no con una base vacía, como la CI).

**Cableado (`index.ts`).** `createSessionService` y `createHoursService` reciben la misma función `authorize` y `isMonthOpen` del servicio de periodos; las siete herramientas se registran con el mismo catálogo de herramientas y las cuatro de escritura entran en `WRITE_TOOLS` (`src/http/rate-limit.ts`). `iniciar_tarea` y `parar_tarea` quedan visibles para el modelo y la App; `corregir_sesion` y `anular_sesion`, solo App.

**Catálogo de herramientas (MCP-004).** `src/security/tool-catalog.json` incluye ya las siete herramientas nuevas y `test/security/tool-catalog.test.ts` pasó al ejecutarla al escribir este documento (1 prueba). Según CLAUDE.md, los cambios a esquemas de herramientas requieren **revisión humana** del cambio del catálogo: esa revisión no consta aquí.

**Actualización (2026-11-26, segunda ronda).** (1) `PeriodService.closeMonth` cierra también las sesiones abiertas que empezaron en el mes: `PeriodRepository.closeMonthAudited` (`src/domain/period.ts`, `src/persistence/postgres-period-repository.ts`) cierra el mes, las sesiones y su auditoría en una sola transacción y devuelve cuántas cerró; reabrir no las reabre. No existe aún herramienta MCP de cerrar mes. Desajuste UTC/Madrid (antes pendiente): RESUELTO (2026-11-26, commit 6cb1a8a, segunda verificación independiente): `monthOf` e `isOpenFor` calculan ahora el mes en Europe/Madrid, igual que el cierre de sesiones, así que tareas, sesiones y cierre usan el mismo mes. Prueba automática: `test/domain/period-madrid-month.test.ts`. Los meses ya cerrados guardados se leen con el borde de Madrid (sin migración: la clave `AAAA-MM-01` no cambia). No hay prueba manual. (2) `anular_sesion` usa el almacén compartido de permisos de un solo uso con el tipo de recurso `sesion`, y `SessionService.checkCancel` comprueba la política sin borrar. (3) `corregir_sesion` rechaza sesiones de más de 7 días (`MAX_SESSION_MS`, tope de seguridad del orquestador). Todo con prueba automática; ningún widget llama aún a `anular_sesion` ni a `corregir_sesion`.

**Todavía no comprobado.** Los widgets en Claude Desktop; el build de las vistas; la ejecución de las pruebas de PostgreSQL y de concurrencia; la prueba manual con el Keycloak de desarrollo; la medida de rendimiento del cálculo (se calcula al consultar, sin caché); el reloj real durante un cambio de hora. Ver la matriz de requisitos (filas con la Parte 12).

## Informe mensual en Excel (Parte 13)

Esta sección describe lo que **existe y tiene pruebas automáticas** al cerrar el desarrollo de la Parte 13. Explicación con ejemplos: `docs/informe-mensual.md`. Datos personales: `docs/privacidad/informe-parte-13.md`. No se ha cambiado nada de lo anterior.

**Módulos nuevos.** El dominio no importa nada de mcp-use, de PostgreSQL ni de Zod.

| Módulo | Qué contiene |
| ------ | ------------ |
| `src/domain/monthly-report/` | `report-model.ts` (modelo del informe, sin identidades), `report-service.ts` (`buildMonthlyReport`), `report-ports.ts` (puerto `DisplayNameDirectory`) |
| `src/domain/hours/hours-service.ts` | Método nuevo `sessionRows`: una fila por sesión que empezó en el rango, con la misma política y el mismo reparto que `consultar_horas` |
| `src/xlsx/` | `workbook.ts` (tipos del libro), `neutralize.ts` (fórmulas y caracteres no válidos), `xlsx-writer.ts` (escribe el `.xlsx` en memoria con `write-excel-file` 4.1.1 y aplica los límites) |
| `src/mcp/report-contracts.ts` | Contratos Zod estrictos de las dos herramientas |
| `src/mcp/tools/` | `generate-report.ts`, `download-report.ts`, `report-projection.ts` (entrada, totales y auditoría), `report-workbook.ts` (modelo a hojas) |
| `src/persistence/` | `in-memory-display-names.ts` y `postgres-display-names.ts` (nombre visible, D3); `Persistence.displayNames` en `create-persistence.ts` |
| `views/informe-mensual/` | El widget (React) y `download-file.ts`, el adaptador de la petición `ui/download-file` |

**Flujo de generar.** La herramienta valida la entrada con Zod → toma el actor del contexto autenticado → `buildMonthlyReport` pide a `HoursService.sessionRows` las sesiones del año hasta el mes pedido (la función de autorización decide el ámbito) → completa los nombres de catálogo y los nombres visibles → construye el modelo → **audita** → devuelve al modelo solo los totales.

**Flujo de descargar.** Igual hasta el modelo → `toWorkbook` lo convierte en las hojas Registro y Resumen → `writeWorkbook` lo escribe **en memoria** (neutralizando todo texto) → **audita** → devuelve el archivo en base64 en `_meta`. El widget lo pasa al cliente con la petición `ui/download-file`. El archivo no se guarda en ningún sitio del servidor.

**No hay ruta HTTP nueva.** El informe viaja por `tools/call` como cualquier herramienta: no hay endpoint de descarga ni enlace firmado (opción A de H8). Las respuestas pasan por los mismos middlewares (Origin, Host, límites, cabeceras).

**Cableado (`index.ts`).** `createReportService` recibe el servicio de horas, el catálogo y `persistence.displayNames`; las dos herramientas comparten `reportDeps` y entran en `WRITE_TOOLS` de `src/http/rate-limit.ts` (límites por minuto y por día).

**Sin migración.** No hay tabla nueva. La auditoría usa la acción `consultar_detalle` y el recurso `consulta` que la base ya admite.

**Catálogo de herramientas (MCP-004).** Las dos herramientas cambian la lista. **Catálogo aprobado por el responsable el 2026-11-26** (18 herramientas): `src/security/tool-catalog.json` incluye `generar_informe` y `descargar_informe`, y su prueba (`test/security/tool-catalog.test.ts`) pasa.

**Todavía no comprobado.** Abrir el `.xlsx` en Excel real; la descarga en un cliente real y que acepte la petición del adaptador; que el widget reciba `_meta`; el rendimiento con 50 000 filas; la prueba manual con Keycloak; las pruebas PostgreSQL de `display-names` en la CI (usa una base vacía; pasaron solo en la base del contenedor).

## Lo que la Parte 1 cambia en este diseño

| Hallazgo de la Parte 1 | Consecuencia en la arquitectura |
| ---------------------- | ------------------------------- |
| Sin `allowedOrigins` no se valida Origin; compara solo nombres de host (H1) | Middleware propio de Origin con orígenes exactos en LC2 (Parte 6) |
| «Solo App» lo aplica el host (H2) | El servidor trata igual las llamadas del modelo y del widget; el borrado lleva permiso temporal (F3) |
| Los tres canales del resultado llegan juntos al host (H9) | Ningún dato «solo para el widget»; solo campos autorizados en LC3 |
| `algorithms` no fijado por defecto (H3) | Emisor y algoritmos explícitos en LC5 (Parte 7) |
| Un nombre de herramienta repetido reemplaza sin aviso (MCP-004) | Registro propio que rechaza duplicados, y el catálogo revisado (Partes 1 y 4) |
| Los recursos se sirven a cualquier cliente (H8) | Informes y descargas solo tras autorizar (Parte 13) |

## Puntos abiertos que se deciden en esta parte

- Forma del permiso temporal de borrado (F3): en T2 (amenazas) y T4 (contratos).
- Cliente de PostgreSQL y migraciones, tecnología del widget y transporte en local: ADR-002, ADR-003 y ADR-004 (T6).
