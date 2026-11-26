# Auditoría de seguridad de mcp-use

**Origen (Plan V5, Parte 1):** «Redactar docs/auditoria-mcp-use.md con el resultado de cada hipótesis (hecho verificado, con enlace al código)». Prompt: «una sección por hipótesis: comportamiento, evidencia, riesgo, mitigación». Refuerzo V3: «ninguna hipótesis no verificada se documentará como control implementado».

**Fecha:** 2026-11-21. **Detalle del trabajo:** `odd/tasks/parte-01-auditoria-mcp-use.md` (L3 y L5).

## Versión auditada

La evidencia vale solo para estas versiones. La prueba `test/characterization/mcp-use/audited-versions.test.ts` falla si cualquiera cambia, y entonces hay que repetir la auditoría.

| Paquete | Versión | Papel |
| ------- | ------- | ----- |
| `mcp-use` | 2.12.3 | Framework del servidor |
| `@mcp-use/cli` | 5.0.0 | `mcp-use dev`, `build` y `start` |
| `@mcp-use/inspector` | 20.3.28 | Inspector (lo monta la CLI) |
| `@modelcontextprotocol/server`, `client`, `core` | 2.3.1 | SDK oficial de MCP (v2, partido en paquetes) |
| `@modelcontextprotocol/ext-apps` | 2.0.3 | Extensión MCP Apps |
| `hono` | 4.13.18 | Servidor HTTP interno |
| `jose` | 6.2.17 | Verificación de JWT |
| `oauth4webapi` | 3.8.8 | Cliente OAuth |

Node 26.13.1. Especificaciones de referencia: MCP 2026-07-28 (modelcontextprotocol.io/specification/2026-07-28) y MCP Apps 2026-01-26 (`ext-apps` v2.0.3, `specification/2026-01-26/apps.mdx`).

**Cómo leer la evidencia:**

- El código de mcp-use en Node es `node_modules/mcp-use/dist/index-node.js`, minificado; se cita el fichero y el nombre de la función. Los `.d.ts` son legibles.
- Cada hipótesis tiene una prueba en `test/characterization/mcp-use/`, con un control que demuestra que la prueba distingue los casos.
- **Verificado** quiere decir que hay una prueba ejecutable o una línea de código concreta. **Depende del host** quiere decir que el servidor no puede comprobarlo; se revisa en la prueba manual de la Parte 4.

## Resumen

| Hipótesis | Respuesta | Resultado | Mitigación | Parte |
| --------- | --------- | --------- | ---------- | ----- |
| H1 Origin y Host | Sin `allowedOrigins` no se valida Origin; las entradas son nombres de host sin esquema ni puerto | Mala | Middleware propio con orígenes exactos | 6 |
| H2 Visibilidad «solo App» | Se declara en `_meta.ui.visibility`; el servidor lista y ejecuta igual | Mala como control | Autorización en el servidor; prueba de la declaración; comprobación manual en el host | 3, 5, 7 |
| H3 OAuth | Valida firma, emisor, `exp`, `aud` y `resource`; rechaza `alg: none` y confusión HS256 | Buena | Fijar `algorithms` y comprobarlo con el proveedor real | 7 |
| H4 Inspector | Lo monta la CLI; `NODE_ENV` no influye | Buena, con matiz | Producción sin `--with-inspector`, comprobado con una prueba | 6, 8 |
| H5 Sin estado | Cumple la 2026-07-28; atiende clientes antiguos sin sesión | Buena, con matiz | Documentado; valorar `legacy: "reject"` | 6, 9 |
| H6 Interfaz de red | `127.0.0.1` por defecto, con validación de Host | Buena | Fijarlo de forma explícita | 6 |
| H7 CSP | Por defecto solo el origen del servidor; se amplía por código o por `CSP_*` | Buena, con matiz | Prueba «sin dominios externos»; sin `CSP_*`; `MCP_URL` fijo | 4, 8 |
| H8 Descargas | Recursos binarios sí; la descarga en el widget depende del host | Parcial | Recurso por usuario tras autorizar, o enlace firmado de un solo uso | 13 |
| H9 Modelo frente a widget | Los tres canales viajan juntos; el servidor no puede reservar datos al widget | Mala | Solo alias en el widget (D3); comprobación por host | 4 |
| AUTH-003 | Token de otro servidor MCP rechazado (401) | Verificado | Repetir con el proveedor real | 7, 9 |
| MCP-001 | El servidor no ve qué host o servidor llama; no delimita texto no fiable | Parcial, depende del host | Delimitar el contenido no fiable; autorización por usuario; modelo de amenazas | 2, 5, 9 |
| MCP-004 | Un nombre repetido reemplaza la herramienta sin aviso | Mala | Catálogo revisado (implementado) y registro que rechace duplicados | 1, 4 |

## H1. ¿`allowedOrigins` valida Host, Origin o ambos? ¿Qué pasa si no se define?

**Comportamiento (verificado).**

- `allowedOrigins` valida **solo** la cabecera Origin; Host es otra opción, `allowedHosts`.
- **Sin `allowedOrigins` no se valida Origin**: una petición con un origen ajeno recibe 200.
- Con `allowedOrigins` definido:
  - un origen ajeno recibe 403 (`Invalid Origin: <host>`);
  - las entradas se comparan como **nombres de host**: `"app.example"` acepta cualquier esquema y cualquier puerto, y una entrada escrita como origen (`"https://app.example"`) no coincide con nada, así que todo se rechaza;
  - `localhost` en cualquier puerto pasa siempre, igual que las peticiones sin Origin;
  - las peticiones GET no se comprueban.
- Con `allowedHosts`, un Host ajeno recibe 403.

**Evidencia.**

- `originValidationMiddleware` y `hostHeaderValidationResponse` (`dist/index-node.js`).
- Opciones en `dist/config.d.ts`.
- Prueba: `h1-allowed-origins.test.ts`.

**Riesgo.** La especificación 2026-07-28 dice: «Servers **MUST** validate the `Origin` header on all incoming connections». Sin configuración, una página web maliciosa puede hablar con el servidor (DNS rebinding). Con configuración, no se distingue `http` de `https` ni un puerto de otro, y un error de formato bloquea a los clientes legítimos.

**Mitigación (Parte 6).**

- Definir siempre `allowedOrigins` y `allowedHosts`.
- Añadir un middleware propio que compare orígenes exactos, con esquema y puerto.
- Cubrirlo con las pruebas 3 y 4 de la Parte 6.

## H2. ¿Los widgets quedan visibles para el modelo? ¿Cómo se marca una herramienta «solo App»?

**Comportamiento (verificado).**

- Las vistas no se convierten en herramientas; se sirven como recursos `ui://views/<nombre>.html` con MIME `text/html;profile=mcp-app`.
- Una herramienta se enlaza a su vista con `view: { name }` (exige `outputSchema`), y el enlace llega en `_meta.ui.resourceUri`.
- Cada vista solo puede enlazarse a una herramienta.
- `visibility: "app"` produce `_meta.ui.visibility: ["app"]`; si no se indica, no se escribe nada y la especificación entiende `["model", "app"]`.
- **El servidor sigue listando y ejecutando la herramienta «solo App».**

**Evidencia.**

- `buildToolUiMeta` y `#validateToolViewBinding` (`dist/index-node.js`); `ToolDefinition.visibility` (`dist/tools.d.ts`).
- Prueba: `h2-view-visibility.test.ts`.
- Especificación MCP Apps: «Host MUST NOT include tools in the agent's tool list when their visibility does not include "model"».

**Riesgo.** Ocultar una herramienta al modelo es una obligación del **host**, no del servidor. Un host que no la cumpla deja al modelo llamar a `editar_tarea` o `borrar_tarea`.

**Mitigación.**

- La visibilidad nunca sustituye a la autorización (CLAUDE.md): toda llamada pasa por la función de autorización (Partes 3, 5 y 7).
- **Aviso para la Parte 5:** su prueba 3 («la lista de herramientas que ve el modelo no incluye editar_tarea ni borrar_tarea») no se puede comprobar desde el servidor. Se propone dividirla en:
  - una prueba automática de que el servidor declara `visibility: ["app"]`;
  - la comprobación manual en Claude Desktop (prueba 8);
  - la confirmación de borrado en el widget (prueba 5).

## H3. ¿El OAuth integrado valida firma, emisor, caducidad y destinatario? ¿Qué rutas crea? ¿Admite CIMD?

**Comportamiento (verificado con tokens firmados en local).**

- Con `oauthCustomProvider` y `createJwtVerifier`, el servidor actúa como **servidor de recursos**:
  - sin token responde 401, con `WWW-Authenticate` apuntando a `/.well-known/oauth-protected-resource/mcp`;
  - publica esos metadatos (`resource` y `authorization_servers`) y copia los del servidor de autorización en `/.well-known/oauth-authorization-server`;
  - no crea rutas de autorización (`/authorize`, `/token`, `/register` responden 404).
- Rechaza con 401 un token:
  - firmado con otra clave;
  - caducado;
  - sin `exp`;
  - de otro emisor;
  - con `alg: none`;
  - firmado con HS256 usando la clave pública como secreto (confusión de algoritmo);
  - cuyo `aud` o cuyo `resource` es otro servidor.
- `requiredScopes` devuelve 403 `insufficient_scope`.
- La única identidad verificada del llamante es el `client_id` (o `azp`) del token.

**Evidencia.**

- `createJwtVerifier` (`dist/chunk-4ICJVJOI.js`): `jose.jwtVerify` con `issuer`, `requiredClaims: ["exp","sub"]` y comprobación del `resource` o del `aud`.
- `oauthCustomProvider` (`dist/oauth/provider.d.ts`).
- Prueba: `h3-oauth.test.ts`.

**No verificado (solo leído en el código).** El modo `oauthProxy` (`dist/oauth/index.d.ts`) convierte el servidor en su propio servidor de autorización:

- rutas `/mcp/oauth/{authorize,consent,callback,token,revoke}` y `/register`;
- registro dinámico de clientes activado por defecto;
- CIMD (`client_id_metadata_document_supported`) activado salvo que haya una lista de clientes.

El plan usa Keycloak como servidor de autorización, así que este modo no se adopta.

**Riesgo.**

- `algorithms` no se fija por defecto («whatever the JWKS advertises»).
- Los mensajes de error distinguen la causa del rechazo (`Token audience does not include the protected resource`); esto revela poco, pero conviene saberlo para la regla de errores genéricos.

**Mitigación (Parte 7).**

- Fijar `algorithms` explícitamente (configuración explícita, CLAUDE.md).
- Repetir estas pruebas contra Keycloak (adaptador `mcp-use/oauth/keycloak` o proveedor propio).
- No usar `oauthProxy`.

## H4. ¿En qué ruta se monta el Inspector, en qué entornos y cómo se desactiva?

**Comportamiento (verificado en el servidor; la CLI, por el código).**

- El `MCPServer` no sirve nunca el Inspector: `/mcp/inspector` da 404 con `NODE_ENV` igual a `test`, `development` o `production`.
- Lo monta la CLI con `mountInspector` en `${basePath}/inspector`:
  - `mcp-use dev` lo monta por defecto y se quita con `--no-inspector`;
  - `mcp-use start` solo lo monta con `--with-inspector`.
- `NODE_ENV` no influye.

**Evidencia.**

- `@mcp-use/cli/dist/chunk-DZMW2TS4.js`, `commands/dev.js` y `start-3X4SQFCT.js`.
- Prueba: `h4-inspector.test.ts`.

**Riesgo.** Basta un `--with-inspector` en el arranque de producción para exponerlo.

**Mitigación (Partes 6 y 8).**

- **Aviso para la Parte 6:** su prueba 9 («Con NODE_ENV=production, la ruta del inspector no responde») parte de una suposición falsa. Se propone comprobar que el **comando de arranque de producción** no lo monta: `/mcp/inspector` debe dar 404.
- En la Parte 8, el arranque queda fijado en el Dockerfile.

## H5. ¿El modo sin estado encaja con la especificación MCP 2026-07-28?

**Comportamiento (verificado).**

- Cada petición construye un servidor del SDK nuevo.
- Las peticiones 2026-07-28:
  - no crean sesión y no emiten `Mcp-Session-Id` (ignoran la que envía el cliente);
  - exigen `MCP-Protocol-Version` y `Mcp-Method`, más `Mcp-Name` en `tools/call` y `resources/read`;
  - si la cabecera y el cuerpo no coinciden, responden 400;
  - si la versión no está soportada, responden -32022.
- Los clientes anteriores (2024-11-05 a 2025-11-25) se atienden por defecto sin sesión (`legacy: "stateless"`), y GET y DELETE responden 204.
- Con `legacy: "reject"` se rechazan.

**Evidencia.**

- `SUPPORTED_MODERN_PROTOCOL_VERSIONS` y `createLegacyStatelessFallback` (`dist/index-node.js`); opción `legacy` (`dist/config.d.ts`).
- Prueba: `h5-stateless-transport.test.ts`.

**Riesgo.** Bajo. La especificación pide 405 para GET y DELETE en un servidor que solo hable 2026; mcp-use responde 204 porque atiende también a clientes antiguos. Aceptar clientes antiguos amplía la superficie.

**Mitigación (Partes 6 y 9).**

- Documentado aquí.
- Cuando los hosts usados (Claude y ChatGPT) hablen 2026-07-28, valorar `legacy: "reject"`.

## H6. ¿En qué interfaz de red escucha por defecto?

**Comportamiento (verificado).**

- `listen()` sin host escucha en `127.0.0.1`: desde otra interfaz da `ECONNREFUSED`, y además activa la validación de Host (403 `Invalid Host`).
- Orden de precedencia: el argumento, luego `HOST`, luego `config.host`, luego `127.0.0.1`.
- Con `0.0.0.0` y sin `allowedHosts`, el servidor es accesible y no valida Host; solo escribe un aviso por consola.
- `mcp-use dev` no usa `listen()`.

**Evidencia.**

- `DEFAULT_LISTEN_HOST` y `resolveListenHost` (`dist/index-node.js`).
- Prueba: `h6-listen-host.test.ts`.

**Riesgo.** Bajo por defecto. Una variable `HOST=0.0.0.0` lo abre sin tocar el código.

**Mitigación (Parte 6).** Fijar el host de forma explícita y cubrirlo con la prueba 2 de la Parte 6. En contenedor, `0.0.0.0` solo junto con `allowedHosts`.

## H7. ¿Cómo se declara la CSP de los widgets?

**Comportamiento (verificado).**

- La CSP se declara en `view.csp` de la herramienta y llega en `_meta.ui.csp` del recurso de la vista.
- Por defecto, `connectDomains` y `resourceDomains` contienen solo el origen del servidor; `frameDomains` y `baseUriDomains` van vacíos.
- Se suman los dominios del autor y los de las variables `CSP_*`.
- El origen automático sale de `MCP_URL` o de la petición.
- La CSP la aplica el host; el servidor solo la declara.

**Evidencia.**

- `buildResourceUiMeta` y `buildMergedResourceCsp` (`dist/index-node.js`); `dist/views/csp-env.d.ts`.
- Prueba: `h7-view-csp.test.ts`.

**Riesgo.** Una variable de entorno puede ampliar la CSP sin pasar por el código ni por la revisión.

**Mitigación.**

- Parte 4, prueba 3: la CSP del widget no permite ningún dominio externo.
- Parte 8: fijar `MCP_URL` y no definir `CSP_*` en producción.

## H8. ¿Puede un widget ofrecer la descarga de un archivo generado por el servidor?

**Comportamiento.**

- **Verificado en el servidor:**
  - el servidor sirve recursos binarios (`blob`), el canal que documenta MCP Apps; el widget los lee con `readServerResource`;
  - cualquier cliente lista y lee el recurso (sin autenticación no hay control por usuario);
  - una URI mal formada (`file://report.xlsx`) se lista pero no se puede leer, sin aviso.
- **Depende del host:** `ext-apps` 2.0.3 ofrece `App.downloadFile`, que pide al host guardar el archivo.
  - El host puede pedir confirmación o negarse.
  - La especificación 2026-01-26 no lo anuncia en `HostCapabilities`.
  - `useFiles()` de mcp-use es solo para ChatGPT.

**Evidencia.**

- `ext-apps` `docs/patterns.md` y `dist/src/app.d.ts`; `mcp-use/dist/react/index.js`.
- Prueba: `h8-downloads.test.ts`.

**Riesgo.** Un recurso con un informe es legible por cualquiera que pueda hablar con el servidor.

**Mitigación (Parte 13).** Como prevé el plan: recurso generado por usuario tras pasar por la autorización, o enlace firmado de un solo uso y corta duración.

> **Nota fechada 2026-11-26 (Parte 13): H8 resuelta con la opción A.** Se deja el texto de arriba tal como estaba.
>
> - **Decisión del responsable:** opción A, descarga desde el widget (L2 de `odd/tasks/parte-13-informe-excel.md`).
> - **Cómo se hace:** la herramienta **solo App** `descargar_informe` entrega el archivo en base64 dentro de `_meta` (clave `archivo_base64`); ni `content` ni `structuredContent` lo llevan. El widget lo pasa al cliente con la petición `ui/download-file` (la que envía `App.downloadFile` de ext-apps 2.0.3), con el archivo como recurso incrustado.
> - **Hallazgo:** mcp-use 2.12.3 **no expone la instancia de `App`** que gestiona por dentro, así que el widget no puede llamar a `App.downloadFile`. `views/informe-mensual/download-file.ts` envía la misma petición JSON-RPC por `postMessage`, con un adaptador propio: `targetOrigin` `"*"` y destino solo `window.parent`; solo acepta respuestas de `window.parent` con su identificador.
> - **Riesgos:** (1) el cliente puede rechazar la descarga; el widget lo avisa. (2) El cliente podría aceptar solo la petición de la `App` registrada y no la del adaptador: **NO COMPROBADO**. (3) El estado interno de `useCallTool` conserva el último resultado, con el base64, hasta cerrar la vista. (4) `"*"` como `targetOrigin`: si el widget se incrustara donde no se espera, el padre recibiría el archivo. (5) **NO COMPROBADO** que el widget reciba `_meta` en un cliente real.
> - **Prueba 7 del plan (enlace firmado):** **no aplica** con la opción A, porque no hay enlace. La sustituyen pruebas automáticas de autorización vigente en cada llamada (otra identidad, rol revocado, entrada estricta, archivo no guardado, solo App y auditoría): `test/mcp/report-abuse.test.ts`, `test/mcp/download-report.test.ts`.
> - **Pruebas del adaptador:** `test/views/informe-mensual/download-file.test.ts` (automáticas).
> - **Estado:** resuelta y documentada; la descarga real en un cliente **no está comprobada**. Detalle en `docs/informe-mensual.md`.

## H9. Tema y estilos del host, apps móviles y qué datos del widget llegan al modelo

**Comportamiento.**

- **Verificado en el servidor:**
  - el resultado de `tools/call` lleva juntos `content`, `structuredContent` y `_meta`, también un `_meta` propio; mcp-use añade `_meta.ui.resourceUri` y `serverInfo`;
  - las listas llevan `ttlMs: 0` y `cacheScope: "private"`.
- **Depende del host:**
  - qué ve el modelo de cada canal;
  - el tema: el `ThemeProvider` de React aplica las variables de estilo del host con `ext-apps`;
  - la visualización en apps móviles.
- La telemetría de mcp-use está apagada desde la Parte 0 (T11).

**Evidencia.**

- `buildToolResultUiMeta` (`dist/index-node.js`); `ThemeProvider` (`dist/react/index.js`).
- Prueba: `h9-result-channels.test.ts`.
- Especificación MCP Apps: la vista recibe los tres campos en `ui/notifications/tool-result`.

**Riesgo.** El servidor no puede garantizar que un dato «solo para el widget» no llegue al modelo. Refuerzo V4: «_meta no es garantía de confidencialidad ni sustituto de autorización».

**Mitigación (Parte 4).**

- El widget muestra solo alias (D3 y D5) mientras no se verifique en cada host.
- Los tres canales solo llevan campos autorizados (D1).
- Comprobación manual en el host de pruebas y en Claude Desktop (prueba 7).

## Requisitos V4.6 de la Parte 1

### AUTH-003. Aislamiento de tokens entre MCP

**Verificado.**

- Un token cuyo `aud` es otro servidor MCP recibe 401 («Token audience does not include the protected resource»), sin ejecutar la herramienta.
- Lo mismo con un claim `resource` de otro servidor.
- Prueba: `h3-oauth.test.ts`.

Se repite con el proveedor real en la Parte 7 y en la verificación final (Parte 9).

### MCP-001. Tool poisoning entre MCP

**Parcial; depende del host.**

- **Verificado en el servidor:**
  - el `clientInfo` lo declara el propio cliente y no se comprueba (un cliente puede decir que es «Claude Desktop»);
  - la única procedencia verificable es el `client_id` del token, que identifica la aplicación del host, no el modelo ni otro servidor;
  - mcp-use devuelve el texto de una herramienta tal cual, sin delimitarlo.
  - Pruebas: `mcp001-multi-server.test.ts` y `h3-oauth.test.ts`.
- **Depende del host o del proveedor de IA:**
  - cómo se combinan las listas de varios servidores;
  - si la salida de un servidor puede dirigir llamadas a otro;
  - el bloqueo entre servidores de las herramientas «solo App» (obligación del host en la especificación MCP Apps).

**Mitigación.**

- La autorización por usuario en el servidor limita el daño de cualquier llamada que provoque otro servidor.
- El modelo no puede editar ni borrar (Partes 3, 5 y 7).
- Parte 5, prueba 7: el contenido no fiable vuelve al modelo delimitado.
- Parte 2: modelo de amenazas.
- Parte 9: prueba con varios servidores.

### MCP-004. Rug pull y shadowing

**Verificado.**

- mcp-use acepta sin error una segunda herramienta con el mismo nombre, y esta reemplaza a la primera: cambian la descripción y el código que se ejecuta.
- Prueba: `mcp004-tool-shadowing.test.ts`.

**Control implementado en esta parte.** `test/security/tool-catalog.test.ts` compara el `tools/list` real del servidor con el catálogo revisado `src/security/tool-catalog.json`:

- cualquier cambio de nombre, descripción, esquema o `_meta` hace fallar la prueba;
- el catálogo se actualiza a mano, así que el cambio aparece en el diff de la PR;
- controles negativos: falla si el catálogo espera una herramienta que no existe y si el servidor añade una que el catálogo no tiene.

**Pendiente.** Parte 4: función de registro propia que rechace nombres repetidos. Parte 9: comprobación del lado del host.

## Cadena de suministro

- mcp-use declara `hono` y `jose` con `^`. El `package-lock.json` las fija, y `audited-versions.test.ts` falla si cambian.
- El SDK oficial va dentro de mcp-use (v2, paquetes `@modelcontextprotocol/*` 2.3.1); `@modelcontextprotocol/sdk` no está instalado.

## Lo que no se ha podido verificar

Se revisa en la prueba manual de la Parte 4 y en la Parte 9:

- Qué ve el modelo de `content`, `structuredContent` y `_meta` en Claude web, Claude Desktop y ChatGPT.
- Si cada host oculta al modelo las herramientas «solo App» y bloquea su uso entre servidores.
- La visualización de widgets en las apps móviles y la adopción del tema del host.
- `App.downloadFile` en cada host.
- El comportamiento con varios servidores MCP conectados a la vez.
- El modo `oauthProxy` (registro dinámico y CIMD): solo leído en el código, no se adopta.
