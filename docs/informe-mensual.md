# Informe mensual en Excel (Parte 13)

Explicación para quien está aprendiendo cómo se genera el informe. Describe lo que **ya está construido** en el código; cada afirmación cita el fichero o la prueba que la fija. Lo que no se ha ejecutado de verdad está marcado **NO COMPROBADO**.

**Fuente de verdad:** `docs/plan/Plan_MCP_App_V5.md`, sección «Parte 13». **Registro de la parte:** `odd/tasks/parte-13-informe-excel.md`. **Datos personales:** `docs/privacidad/informe-parte-13.md`.

**Cómo leer las pruebas.** «Prueba automática» es una prueba de Vitest que se ejecuta sola. «Prueba manual» es algo que una persona hace con el programa real (Excel, Claude Desktop, Keycloak). **En esta parte hay pruebas automáticas y ninguna manual**, así que nada de lo de abajo se llama «verificado».

## Qué es y cómo se pide

A final de mes, una persona pide su informe y obtiene un archivo Excel (`informe-AAAA-MM.xlsx`) con dos hojas, **Registro** y **Resumen**. Lo que ve depende de su rol.

Hay **dos herramientas** (`src/mcp/tools/`):

| Herramienta | Quién la ve | Qué hace | Qué devuelve |
| ----------- | ----------- | -------- | ------------ |
| `generar_informe` | El modelo y la App | Calcula el informe, lo audita y abre el widget «Informe mensual» | **Solo** la confirmación y los totales |
| `descargar_informe` | **Solo la App** (`visibility: "app"`) | Calcula **el mismo** informe, escribe el `.xlsx` en memoria, lo audita y lo entrega | El nombre, el tipo y el tamaño del archivo, y el archivo en base64 dentro de `_meta` |

Las dos reciben la misma entrada (`informeEntrada` en `src/mcp/report-contracts.ts`):

| Campo | Qué es | Obligatorio |
| ----- | ------ | ----------- |
| `mes` | Mes con la forma `AAAA-MM` | Sí |
| `ambito` | `propio` o `equipo` (solo lo usa el responsable) | No |
| `tecnico` | Filtro por **alias** (`TEC-0001`), nunca por identificador | No |
| `cliente_id` | Filtro por cliente (UUID v4) | No |
| `bloque_id` | Filtro por bloque (UUID v4) | No |
| `motivo` | Motivo de Dirección para ver el detalle (hasta 500 caracteres) | No |

La entrada es **estricta**: un campo desconocido invalida la petición, y no existe ningún campo para indicar quién eres. **Quién pide sale siempre del contexto autenticado** del servidor (`currentActor`), nunca de los argumentos.

El widget (`views/informe-mensual/`) tiene un selector de mes (por defecto, el mes anterior en hora de Madrid), los filtros, el botón «Generar» y el botón «Descargar». «Descargar» se habilita después de generar.

## Qué lleva el Excel

### Hoja «Registro»

Una fila por **sesión de trabajo** que empezó en el mes. Las columnas (`RECORD_COLUMNS` en `src/mcp/tools/report-workbook.ts`):

| Columna | Qué contiene |
| ------- | ------------ |
| Fecha | Día de Madrid en que **empezó** la sesión (`AAAA-MM-DD`) |
| Técnico | Nombre visible y alias, como `Ana (TEC-0001)`; si no hay nombre visible, solo el alias (D3) |
| Cliente | Nombre del cliente, o vacío si la tarea no tiene |
| Subcliente | Nombre del subcliente, o vacío |
| Proyecto | Nombre del proyecto, o vacío |
| Presupuesto | Número del presupuesto, o **«Sin presupuesto»** si la tarea no tiene |
| Bloque | `Departamento / Bloque`, o vacío |
| Hora de inicio | `HH:mm`, hora de Madrid |
| Hora de fin | `HH:mm`, hora de Madrid; vacía si la sesión sigue abierta |
| Día de fin | Solo se rellena si la sesión **pasa de medianoche**; así «Hora de fin» sigue siendo una hora |
| Duración real (h) | Lo que duró la sesión, número con dos decimales |
| Horas imputadas (h) | Lo que le toca tras repartir el tiempo entre sesiones simultáneas, número con dos decimales |

«Día de fin» es una columna añadida por la implementación; el plan no la pedía (S2). Las dos últimas columnas son números, no texto.

**Ejemplo sintético.** Un técnico `TEC-0001` tiene dos sesiones de 2 h al mismo tiempo. La duración real de cada una es 2,00 h, pero las horas imputadas son 1,50 h y 1,50 h (el reparto de `docs/horas-y-reparto.md`; prueba automática `test/domain/monthly-report/report-service.test.ts`, «sesiones solapadas: duración real 2 h y 2 h, imputadas 1,5 h y 1,5 h»).

### Hoja «Resumen»

Una sola tabla con las columnas **Sección**, **Concepto**, **Horas del mes** y **Horas del año** (el escritor admite una tabla por hoja). De arriba abajo:

1. Líneas de información: mes, ámbito y filtros usados (técnico por alias, cliente y bloque por nombre).
2. Si el informe es solo de resumen (Dirección sin motivo), una nota que lo explica.
3. Totales: horas imputadas (mes y año), horas reales y horas sin presupuesto.
4. Cinco tablas: **Cliente**, **Bloque**, **Subcliente**, **Proyecto** y **Presupuesto**. Lo que no tiene vínculo se agrupa como «Sin cliente», «Sin bloque», «Sin subcliente», «Sin proyecto» o «Sin presupuesto», siempre al final. Un identificador que no está en el catálogo sale como «(desconocido)», nunca el identificador.

«Horas del año» es el año natural **hasta el final del mes pedido**. El filtro por bloque del plan está disponible (`bloque_id`) y vale para todo el informe.

## Por qué el Excel lleva valores y no fórmulas

Las horas imputadas salen de un algoritmo de reparto (`src/domain/time/allocation.ts`) y de un redondeo por resto mayor (`src/domain/time/rounding.ts`) que garantiza que las filas suman el total. Excel **no puede reproducir eso con una fórmula sencilla**, y si lo intentara, el resultado podría diferir del que muestra `consultar_horas`.

Por eso el servidor calcula todo y el archivo lleva **solo valores**:

- las horas son números ya calculados, con formato de dos decimales;
- los textos son cadenas, nunca fórmulas;
- el libro no contiene **ningún** elemento de fórmula (`<f>`). Lo comprueba una prueba automática sobre el XML real: `test/xlsx/xlsx-formula-evidence.test.ts`, «no hay ningún elemento <f> (fórmula) en ninguna hoja».

Esto también es la base de la defensa contra la inyección de fórmulas: si el archivo no tiene fórmulas, no hay nada que «ejecutar», salvo que Excel reinterprete un texto al editarlo (ver abajo).

## Cómo se neutraliza la inyección de fórmulas

**El ataque.** Un texto que empieza por `=`, `+`, `-` o `@` puede ser tratado por Excel como fórmula (por ejemplo `=1+1`, o una orden más peligrosa). Los títulos de tareas, los nombres de catálogo, el nombre visible y el alias son **texto escrito por personas**, es decir, dato no fiable (CLAUDE.md). Si alguien pone un título malicioso, el informe lo llevaría a la hoja de un compañero.

**La defensa** (`src/xlsx/neutralize.ts` y `src/xlsx/xlsx-writer.ts`). Hay tres capas, y todas se aplican a **todo** texto que llega a una celda, incluidas las cabeceras:

1. **Las celdas de texto se escriben como cadena** (`type: String`) con formato de texto `@`, para que Excel no las reinterprete como número, fecha o fórmula.
2. **`neutralizeText` antepone una comilla simple** (`'`) si el texto podría ser una fórmula. Lo es cuando su primer carácter «de verdad» es `=`, `+`, `-` o `@`, o cuando empieza por tabulador o retorno de carro.
3. **No se confía solo en el prefijo simple.** Antes de mirar el primer carácter, la función:
   - quita los caracteres **invisibles** (`stripInvisible`, la misma definición que la normalización y la importación);
   - salta espacios y caracteres de control del principio;
   - pasa el carácter por **NFKC**, de modo que los de **ancho completo** (`＝ ＋ － ＠`) cuentan como `= + - @`;
   - elimina antes los caracteres que XML 1.0 no admite (controles salvo tabulador, salto de línea y retorno de carro, y los no caracteres `U+FFFE` y `U+FFFF`) y los sustitutos sueltos, que corromperían el archivo.

Los **números nunca pasan por aquí**: un número negativo sigue siendo un número.

**Ejemplo sintético, con el resultado real de ejecutar `neutralizeText`:**

| Texto de entrada | Texto que se guarda |
| ---------------- | ------------------- |
| `=1+1` | `'=1+1` |
| `@SUM(1+1)` | `'@SUM(1+1)` |
| `+1` | `'+1` |
| `-2` | `'-2` |
| tabulador + `abc` | comilla + tabulador + `abc` |
| retorno de carro + `abc` | comilla + retorno de carro + `abc` |
| `＝1+1` (ancho completo) | `'＝1+1` |
| espacio + `=1+1` | `'` + espacio + `=1+1` |
| carácter invisible (`U+200B`) + `=1+1` | `'` + carácter invisible + `=1+1` |
| `Revisión normal` | `Revisión normal` (sin cambios) |
| `a=1` | `a=1` (no empieza por `=`) |

Así, un título `=1+1` queda en el archivo como **la cadena** `'=1+1`: Excel la muestra como texto y no calcula nada.

**Evidencia (pruebas automáticas, no abre Excel).** `test/xlsx/xlsx-formula-evidence.test.ts` genera un libro con quince textos hostiles (incluidos `=HYPERLINK(...)`, `+cmd|...`, tabulador, retorno de carro, espacios, invisibles y ancho completo) y comprueba sobre el **XML real**:

- no hay ningún elemento `<f>`;
- cada celda de texto es una cadena compartida (`t="s"`), nunca `t="str"`, `t="n"` ni `t="e"`;
- todas las cadenas hostiles están guardadas con la comilla delante;
- releído con `read-excel-file`, las celdas son texto con la comilla delante y las horas son un número;
- un texto inofensivo no lleva comilla.

Además, `test/xlsx/neutralize.test.ts` (la función sola, incluida la idempotencia) y `test/mcp/download-report.test.ts` («títulos, nombres de catálogo, nombre visible y alias llegan como texto, sin celdas de fórmula», prueba 5 del plan).

**NO COMPROBADO.** Que Excel real, abriendo el archivo, muestre estas celdas como texto y **sin avisos**. La biblioteca escribe además un fragmento `<xf ></xf>` con un espacio en `styles.xml` que parece raro y que **no se ha abierto en Excel** para ver si lo acepta. Tampoco se ha probado en LibreOffice u otros lectores. El criterio de aceptación «se abre en Excel sin avisos» (S8) **queda abierto**.

## Alcance según el rol

Lo decide **solo** la función de autorización, a través de `HoursService.sessionRows` (la misma política y el mismo reparto que `consultar_horas`). Ni `generar_informe` ni `descargar_informe` ni el servicio de informes comprueban roles por su cuenta.

| Rol | Qué obtiene | Notas |
| --- | ----------- | ----- |
| Técnico | **Nada: no puede pedir el informe** (decisión de la persona responsable, 2026-11-27, que sustituye a «pedir su informe» del plan V5) | Cualquier petición, con cualquier ámbito o filtro, responde `no_autorizado` y no deja rastro |
| Responsable | `propio`: lo suyo. `equipo`: su equipo **solo en las fechas en que cada técnico estuvo a su cargo** | Sin indicar ámbito, el más estrecho |
| Administración | **Global**, con filtros opcionales por técnico (alias), cliente y bloque | Un alias desconocido se rechaza |
| Dirección | **Solo el resumen**: Registro vacío, sin técnicos ni alias. Con `motivo`, el detalle, y el motivo queda auditado | **Decisión V5 D2** |
| Token sin rol conocido | Deniega | `no_autorizado` |

**Decisión V5 D2 sobre el texto del plan.** El plan (S3) dice «Administración y Dirección, el global». La decisión V5 D2 manda: Dirección recibe resúmenes, y el detalle por técnico solo si indica un motivo, que se audita. El informe lo cumple igual que `consultar_horas`. Si falla la auditoría del motivo, no hay detalle (prueba automática `test/domain/monthly-report/report-scope-abuse.test.ts`, bloque «dirección (V5 D2)»).

Pruebas de abuso (prueba 4 del plan, automáticas): `test/domain/monthly-report/report-scope-abuse.test.ts` y, a través de la herramienta, `test/mcp/generate-report.test.ts` («alcance por rol a través de la herramienta»).

## D3: nombre visible y alias

En la columna «Técnico» sale el **nombre visible** y el **alias**. **Nunca** el nombre completo, el `subject` del proveedor de identidad ni el `tecnico_id`.

- El nombre visible se lee de `app.users.nombre_visible` (`src/persistence/postgres-display-names.ts`), o de la memoria en pruebas (`in-memory-display-names.ts`). Se lee **solo** esa columna: nunca el rol ni identidad alguna.
- Sin nombre visible, se muestra solo el alias.
- El modelo del informe (`report-model.ts`) no tiene ningún campo de nombre completo, `subject` ni identificador interno.
- Prueba automática: `test/mcp/download-report.test.ts` («muestra el nombre visible y el alias, y nunca el subject ni el tecnico_id», prueba 9) y `test/domain/monthly-report/report-scope-abuse.test.ts` («ninguna salida, para ningún rol, lleva identificadores internos»).

## Mes cerrado y determinismo

**Qué es determinista.** El **modelo del informe**: las mismas filas, los mismos grupos y el mismo orden, aunque los equipos cambien después del cierre del mes. El historial de equipos no se reescribe, así que lo que ve un responsable de un mes cerrado no cambia. El orden de las filas es explícito (inicio, alias, fin, tarea e identificador de sesión). Prueba automática: `test/domain/monthly-report/report-closed-month.test.ts` y `test/mcp/generate-report.test.ts` («aunque cambien los equipos después, el informe de junio no cambia», prueba 6).

**Qué NO es determinista.** Los **bytes del archivo `.xlsx`**. Un `.xlsx` es un zip, y el zip guarda la **hora de generación** (formato DOS, resolución de 2 segundos). Dos descargas del mismo informe en segundos distintos dan archivos con bytes distintos, aunque el contenido sea el mismo. La prueba «genera los mismos bytes para el mismo libro con el reloj fijo» (`test/xlsx/xlsx-writer.test.ts`) fija el reloj, por eso funciona.

**Limitaciones conocidas.**

- Una **sesión se cuenta entera en el mes en que empezó** (L5 de la Parte 12). `consultar_horas` parte el tiempo por días de Madrid, así que si una sesión cruza el fin de mes, los totales del informe **pueden diferir** de los de `consultar_horas` por el tiempo que cae en el mes siguiente. La prueba 2 del plan («totales iguales») se ha comprobado con sesiones que no cruzan el fin de mes.
- Los **nombres de catálogo** (cliente, bloque, proyecto, presupuesto) y los nombres visibles se leen **al generar**. Si después se renombra un cliente, el informe de un mes cerrado cambia el **texto**, no las horas (prueba automática que lo fija: «limitación conocida: renombrar un cliente cambia el TEXTO del informe, no las horas»).

## Qué ve el modelo

Solo la **confirmación y los totales** (`generarInformeSalida`): mes, ámbito aplicado, si hay detalle, número de sesiones, total de horas imputadas, total de horas reales y horas sin presupuesto. Más una frase corta de texto. **No** recibe filas, nombres, alias ni el archivo.

Cómo se garantiza:

- La salida de `generar_informe` es estricta y está construida **a partir de los totales** (`toReportOutput` en `report-projection.ts`).
- El archivo viaja en `descargar_informe`, **solo App**, dentro de `_meta` (clave `archivo_base64`), no en `content` ni en `structuredContent`.
- Prueba automática: `test/mcp/generate-report.test.ts` («devuelve solo confirmación y totales, con un texto corto, sin filas ni nombres», pruebas 1 y 8) y `test/mcp/download-report.test.ts` («el archivo va en _meta, nunca en content ni en structuredContent»).

**Limitación.** «Solo App» es una promesa del host, **no un control** (igual que en las Partes 11 y 12): un cliente que llame a `descargar_informe` directamente recibe el archivo si su rol lo permite. Por eso cada llamada vuelve a autorizar. El modelo no debería ver el archivo, pero la garantía fuerte es que **ninguna herramienta visible para el modelo lo devuelve**.

## Límites

Valores de `src/xlsx/xlsx-writer.ts` y `src/domain/monthly-report/report-model.ts`. Se rechazan con un error claro; **no se trunca nada en silencio**.

| Límite | Valor |
| ------ | ----- |
| Hojas por libro | 10 (el informe usa 2) |
| Filas por hoja | 50 000 |
| Columnas por hoja | 50 |
| Caracteres por celda | 32 767 (se cuenta **después** de añadir la comilla) |
| Filas del Registro de un informe | 50 000 (el servicio rechaza antes de construir el libro) |
| Nombre de hoja | 31 caracteres, sin `[ ] : * ? / \` |
| Motivo de Dirección | 500 caracteres |

Si el informe tiene demasiadas filas, el mensaje dice: «Acótalo por técnico, cliente o bloque». Además, las dos herramientas **cuentan en los límites de escrituras por minuto y por día** (`WRITE_TOOLS` en `src/http/rate-limit.ts`), aunque no escriben datos del usuario: son sensibles (datos de varios técnicos) y costosas (leen un año de sesiones y construyen un libro en memoria). El conjunto `WRITE_TOOLS` lo recorre `test/http/rate-limit.test.ts` (ahora con estas dos herramientas); ejecutar esa prueba al cerrar la parte no consta en este documento.

**NO COMPROBADO.** El **rendimiento** con 50 000 filas reales (memoria y tiempo de generación): solo hay pruebas con tamaños pequeños y la prueba del límite.

## Política de exportaciones (refuerzo V3)

El plan V3 pide una política de exportaciones. Así se aplica hoy:

| Principio | Cómo se aplica | Estado |
| --------- | -------------- | ------ |
| Alcance por finalidad | El ámbito lo decide la función de autorización según el rol; Dirección solo resumen salvo motivo | Prueba automática |
| Mínimo conjunto de columnas | Solo las doce columnas del Registro; nada de nombre completo, `subject` ni identificadores | Prueba automática |
| Auditoría | Cada generación y cada descarga dejan una entrada (ver `docs/privacidad/informe-parte-13.md`); sin rastro no hay datos | Prueba automática |
| Sin copias locales en el servidor | El archivo se escribe **en memoria** y no se guarda en disco ni en memoria compartida. Dos descargas generan dos libros (`test/mcp/report-abuse.test.ts`, «el archivo no se guarda») | Prueba automática |
| Sin caché compartida | Las respuestas llevan las cabeceras de no almacenar de la Parte 6 | Pruebas automáticas de la Parte 6 para las cabeceras generales (`test/http/cors-cache.test.ts`); **no hay una prueba propia** de estas dos herramientas ni de un cliente real |
| Re-autorización en cada llamada | No hay enlace ni token de descarga que reutilizar: cada llamada a `generar_informe` y `descargar_informe` vuelve a autorizar con la identidad, el scope y el rol **vigentes** | Prueba automática |
| Copias locales en el equipo de quien descarga | **PENDIENTE de decisión del responsable** | Pendiente |
| Enlaces ligados a identidad y de corta caducidad | **No aplican** con la opción A (ver H8 abajo) | No aplica |

## H8: cómo se entrega el archivo (resuelta el 2026-11-26)

**Pregunta (H8).** ¿Puede un widget ofrecer la descarga de un archivo generado por el servidor?

**Decisión del responsable: opción A**, descarga directa desde el widget (registrada como L2 en `odd/tasks/parte-13-informe-excel.md`).

**Cómo se hace.**

1. El widget llama a `generar_informe` y muestra los totales.
2. Al pulsar «Descargar», llama a `descargar_informe` con los mismos argumentos. El servidor vuelve a autorizar, construye el mismo informe, escribe el `.xlsx` en memoria, lo audita y lo devuelve en `_meta.archivo_base64`.
3. El widget pasa el archivo al cliente (el host) con la petición **`ui/download-file`** del estándar MCP Apps (la misma que envía `App.downloadFile` de ext-apps 2.0.3), con el archivo como recurso incrustado (`blob` en base64).
4. El host decide: normalmente pide confirmación a la persona y guarda el archivo, o lo rechaza.

**Hallazgo.** mcp-use 2.12.3 **no expone la instancia de `App`** que gestiona por dentro, así que el widget no puede llamar a `App.downloadFile`. Crear una segunda `App` con ext-apps repetiría el saludo con el host. Por eso `views/informe-mensual/download-file.ts` envía la **misma petición JSON-RPC por `postMessage`** y espera la respuesta con su identificador, con el mismo contrato que `App.downloadFile` (devuelve el resultado del host y lanza si caduca). Si mcp-use publica un hook para la `App`, basta con sustituir este módulo.

- El destino es **solo `window.parent`** (lo único que puede recibir un `postMessage` de un iframe) y se ignoran las respuestas que no vienen de `window.parent` o que traen otro identificador.
- El `targetOrigin` es el **origen del padre inmediato** (`location.ancestorOrigins[0]`, o el origen del `document.referrer` si el navegador no lo ofrece); nunca `"*"`. Semgrep (`wildcard-postmessage-configuration`) bloqueó el `"*"` original en la CI. Si no hay un origen `http(s)` utilizable, el adaptador rechaza **antes de enviar** con «No se puede determinar el origen del host para la descarga.». **No comprobado** en Claude Desktop: si el host no ofrece ninguno de los dos, la descarga fallará de forma cerrada en lugar de enviar el archivo a un destino no identificado.
- Espera máxima de 120 segundos (el host suele mostrar un diálogo).

**Riesgos.**

- El **cliente puede rechazar** la petición. El widget lo avisa sin romperse (pruebas automáticas, `test/views/informe-mensual/view.test.tsx`: «si el host devuelve isError, avisa de que el cliente no permitió la descarga»).
- El cliente podría aceptar solo la petición de **la `App` registrada**, y no la del adaptador propio. **NO COMPROBADO.**
- **`useCallTool` conserva el último resultado** (con el archivo en base64) en su estado interno hasta que se cierra la vista. El widget no lo guarda ni lo muestra (prueba «no deja el archivo en pantalla ni en el DOM tras la descarga»), pero el estado interno de la biblioteca sigue ahí mientras la vista está abierta.
- **NO COMPROBADO:** que el widget reciba `_meta` en un cliente real (las pruebas usan un doble de `useCallTool`).

**La prueba 7 del plan (enlace firmado) NO aplica con la opción A.** No hay enlace que caduque, se reutilice o se use con otra identidad. Qué la sustituye (pruebas automáticas, `test/mcp/report-abuse.test.ts`, bloque «autorización vigente en cada llamada (equivalente de la prueba 7, opción A)»):

- «otra identidad solo obtiene lo suyo: no se reutiliza nada de la llamada anterior»;
- «un rol revocado entre dos llamadas deja de obtener el informe»;
- las dos herramientas rechazan entradas con campos de más (entrada estricta);
- «el archivo no se guarda: dos descargas generan dos libros y nada queda en el servidor»;
- `descargar_informe` es solo App y cada descarga queda auditada (`test/mcp/download-report.test.ts`).

La nota fechada de H8 está en `docs/auditoria-mcp-use.md`.

## Qué NO está comprobado

Ninguna de estas cosas se ha ejecutado de verdad:

1. Abrir el `.xlsx` en **Excel real**, sin avisos y con el formato esperado, y la rareza `<xf ></xf>` de `styles.xml`.
2. La **descarga real en un cliente** (Claude Desktop u otro) y que el cliente acepte la petición `ui/download-file` del adaptador.
3. Que el **widget reciba `_meta`** de `descargar_informe` en un cliente real.
4. El **rendimiento con 50 000 filas** reales.
5. La **prueba manual con Keycloak** (el rol sale de `realm_access.roles`).
6. Que la **CI usa una base vacía**: las pruebas PostgreSQL de `display-names` (`test/persistence/postgres-display-names.integration.test.ts`) pasaron solo en la base del contenedor de desarrollo.
7. La **revisión del catálogo de herramientas**: el catálogo de 18 herramientas, con `generar_informe` y `descargar_informe`, fue **aprobado por el responsable el 2026-11-26** y está aplicado en `src/security/tool-catalog.json`; su prueba pasa.

## Catálogo de herramientas (MCP-004)

Las dos herramientas nuevas cambian la lista de herramientas, y CLAUDE.md exige revisión humana de los cambios en esquemas de herramientas. **Catálogo propuesto en `src/security/tool-catalog.new.json`, pendiente de aprobación.** Hasta que el responsable lo apruebe, no se da por actualizado.

## Descarga por enlace de un solo uso (2026-11-27)

**Por qué.** Comprobado a mano: Claude Desktop **no permite guardar archivos desde un widget**, ni con la petición `ui/download-file` (la rechaza sin ningún cuadro de diálogo) ni con un enlace de descarga sobre un Blob (el navegador embebido lo bloquea). Por eso el Excel se entrega por un enlace que se abre en el **navegador de verdad**.

**Cómo funciona.**
1. Al pulsar «Descargar Excel», `descargar_informe` (solo App) comprueba el permiso y devuelve el **nombre** y un **enlace de un solo uso** que caduca al minuto. No genera ni guarda el archivo.
2. El widget muestra el enlace con una cuenta atrás y la dirección en texto, por si el host no lo abre al hacer clic.
3. Al abrirlo (`GET /descargas/<código>`), el servidor redirige a Keycloak: inicio de sesión con PKCE en el cliente `mcp-app-descargas`. Si el navegador ya tiene sesión, no pide la contraseña.
4. Keycloak devuelve a `GET /descargas/retorno`. El servidor comprueba el `id_token`, **gasta** el permiso y solo entrega el archivo si la persona es **la misma que lo pidió**. Lo genera en ese momento, deja la auditoría (`descargar`) y responde con `Content-Disposition: attachment`, sin caché.
5. Cualquier otro caso (otra persona, enlace caducado, gastado o inventado, fallo del inicio de sesión) da un texto fijo y genérico.

**Piezas.** `src/security/download-grants.ts` (permisos), `src/security/download-login.ts` (flujo con PKCE), `src/auth/id-token-verifier.ts`, `src/mcp/report-download.ts` (pedir y entregar), `src/http/download-route.ts` (rutas) y `views/informe-mensual/` (el enlace). El cliente de Keycloak está en `deploy/keycloak/realm-mcp-app.json` y lo crea, idempotente, `scripts/deploy/crear-usuarios-produccion.sh` en los realms que ya existen. **Caddy no cambia:** todo lo que no es `/auth/` ya va al servidor.

**Amenaza y límites:** AM-56 en `docs/amenazas.md`.

**Sin comprobar a mano:** el flujo completo con Keycloak y que Claude Desktop abra el enlace al hacer clic.
