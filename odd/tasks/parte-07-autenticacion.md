# Parte 7: Autenticación y multiusuario (Etapa 3)

Objetivo: cada petición lleva un token emitido por Keycloak y el servidor sabe quién llama sin manejar contraseñas; cada usuario solo accede a lo suyo. Fuente de verdad: `docs/plan/Plan_MCP_App_V5.md` (sección «Parte 7», refuerzos V3 y V4), `docs/auditoria-mcp-use.md` (H3, AUTH-003), `docs/amenazas.md` (AM-01, AM-02, AM-03, AM-07, AM-16, AM-19).
Rama: `stacked-to-main` en tres PR: A `parte-07/keycloak` (preparación), B `parte-07/servidor-recurso` (C1–C5), C `parte-07/aislamiento-cierre` (C6–C10). Ejecutor de pruebas: Vitest. Paradas al final de cada PR y en las decisiones bloqueantes (L2); la PR A siempre para con el diff (configuración de seguridad).
Estado: PR A mergeada (#34); PR B mergeada (#35); PR C lista para entregar en `parte-07/aislamiento-cierre` (L27).

## Specs

Los requisitos citan el plan literalmente. Precedencia (del plan): «decisiones V5 > Anexo V4 > Anexo V3 > texto base».

- **S1 — Objetivo (literal).** «cada petición llevará un token emitido por un proveedor de identidad, y el servidor sabrá quién llama sin manejar nunca contraseñas.» «[Recomendación] Para aprender, usaremos Keycloak en Docker en tu equipo».
- **S2 — Preparación (literal, prompt).** «Preparación (detente al terminar): propón un docker-compose con Keycloak para desarrollo, un realm de prueba, dos usuarios ficticios (pepe y luis) y los scopes tareas:leer y tareas:escribir. Secretos solo en variables de entorno, nunca en el repositorio.»
- **S3 — Pruebas que guiarán el desarrollo (literal, prompt).**
  1. «Sin token -> 401 con WWW-Authenticate que apunta a los metadatos del recurso protegido.»
  2. «Documento de metadatos del recurso protegido correcto.»
  3. «Abuso: tokens con firma inválida, caducados, de otro emisor o para otro destinatario -> 401. Genera claves de prueba solo para los tests.»
  4. «Abuso: token con solo tareas:leer no puede escribir.»
  5. «La identidad sale del campo sub del token; los contratos Zod son estrictos y rechazan campos extra.»
  6. «Abuso (BOLA): con el token de pepe, ninguna herramienta permite leer o modificar tareas de luis.»
  7. «Los tokens no aparecen en registros y nunca se reenvían a otros servicios.»
  8. «Explícame cómo hacer la prueba manual con los dos usuarios.» Texto base: «*Manual*: con dos usuarios de prueba en Keycloak, cada uno ve solo sus tareas.»
- **S4 — Controles (literal).** «OAuth 2.1 según la especificación de autorización de MCP (suplantación), validación completa del token (tokens robados o de otros servicios), scopes (mínimo privilegio), propietario en cada operación (BOLA), sin reenvío de tokens (diputado confundido).» Etapa 4: «la comprobación de propietario de esta parte se escribe ya como una función de autorización centralizada».
- **S5 — Criterios de aceptación (literal).** «Las ocho pruebas pasan, incluida la manual.» «Las pruebas de propietario de las Partes 3 y 5 siguen pasando, ahora con identidades reales.» «Ningún secreto del proveedor de identidad está en el repositorio.» «Puedes explicar el flujo de inicio de sesión paso a paso, sin mirar la documentación.» «[V5] Se cumplen los criterios de los refuerzos V3 y V4 de esta parte.» Prompt: «Al terminar, explícame el flujo completo de inicio de sesión con mis palabras: quién habla con quién y qué comprueba cada parte.»
- **S6 — Refuerzo V4 (literal).** «OAuth 2.1 fuera del chat mediante Keycloak/Entra ID; tokens específicos del recurso MCP y validación criptográfica iss/aud/exp/nbf/scope. Resolver identidad por tupla (issuer, subject) exclusivamente en backend.» «Prohibir token passthrough; comprobar revocación/ventana de permisos; MFA o autenticación reforzada para funciones administrativas; nunca pedir contraseñas, MFA ni JWT por chat.»
- **S7 — Refuerzo V3 (literal).** «Documentar caducidad y revocación de JWT, revalidación de roles y procedimientos para sesiones activas. Un rol eliminado del proveedor no desaparece automáticamente de un token aún válido.» «Verificar audience, issuer, subject, scope, caducidad y vínculo con el recurso protegido. Probar ataques de token cruzado y revocación antes de una operación sensible.» Criterio: «Una pérdida de permisos se refleja dentro de la ventana de revocación definida y comprobada; las escrituras sensibles fallan en ausencia de autorización actual.»
- **S8 — Requisitos de la matriz V4 (V4.9: «ALIAS-003, ALIAS-008, AUTH-001, AUTH-002, AUTH-003, AUTH-004, AUTH-005, AUTH-006, AUTH-007, AUTH-008»).**
- **S9 — Decisiones aprobadas en L2 (supuestos de implementación, no requisitos del plan).**
  - D-1: proveedor genérico de mcp-use (`oauthCustomProvider` + `createJwtVerifier`) apuntado a Keycloak, con `algorithms: ["RS256"]` explícito (H3: el adaptador de Keycloak no permite fijarlos). Sin dependencias nuevas en el código.
  - D-2: identidad por (emisor, `sub`) traducida al identificador interno; alta automática en el primer acceso; mapa en memoria hasta la Parte 8 con adaptador PostgreSQL de `identity.identities` probado contra la base de pruebas. Desaparece `LOCAL_OWNER_ID`.
  - D-3: scopes `tareas:leer` y `tareas:escribir` (no `tasks:*` de la prueba H3).
  - D-4: tokens de acceso de 5 minutos como ventana de revocación.
  - D-5: pendientes que se cierran aquí: permiso de borrado ligado a la sesión del token (RP-1 de la Parte 5), cupo por persona para todas las peticiones (Parte 6), documento de caducidad y revocación.

## Tasks

| ID | Specs | Ruta | Tarea | Estado | Commit |
| --- | --- | --- | --- | --- | --- |
| P0 | S2 | inline | Keycloak en el compose, realm de prueba, secretos en `.env.keycloak`, cortafuegos | hecho (L5, L6) | `fe9ddb3` |
| C1 | S3.1 | inline | Sin token: 401 con `WWW-Authenticate` hacia los metadatos | hecho | `a2cb978` |
| C2 | S3.2 | inline | Metadatos del recurso protegido | hecho | `a2cb978` |
| C3 | S3.3, S6, S7 | inline | Tokens inválidos (firma, caducidad, `nbf`, emisor, destinatario, `alg`) → 401 | hecho | `a2cb978` |
| C4 | S3.4 | inline | Solo `tareas:leer` no escribe | hecho | `eb578b0` |
| C5 | S3.5, S6 | inline | Identidad de (emisor, `sub`); contratos estrictos | hecho | `541d187` |
| C6 | S3.6 | inline | BOLA en las cinco herramientas | hecho (L14) | `14fde90` |
| C7 | S3.7, S6 | inline | Tokens fuera de los registros y sin reenvío | hecho (L15) | `6364ba1` |
| C8 | S3.8 | inline | Prueba manual con pepe y luis | hecho (L21, L22) | `b62bdfb`, `21fb9c3`, `f872be3` |
| C9 | S7, S9 D-5 | inline | Permiso ligado a la sesión, cupo por persona, caducidad y revocación | hecho (L20, L23) | `b019d52`, `fb4cfe0`, `0082d8f` |
| C10 | S5, S8 | inline | Cierre: matriz, Snyk, explicación del flujo | hecho (L24–L27) | `0b27645`, `78bca32`, `c697080` |

## Log

- **L1 (2026-11-23, petición original, literal):** «Sí, propón el plan de la Parte 7».
- **L2 (2026-11-23, plan aprobado, literal):** «Sí, apruebo el plan, sigue». Incluye las paradas al final de cada PR y las decisiones de S9.
- **L3 (2026-11-23, Snyk tras la Parte 6):** con `main` en `59b89b3` y sesión iniciada por el responsable, `snyk_code_scan` del proyecto: 0 avisos en `src/` e `index.ts`; 3 de gravedad baja en pruebas de la Parte 1, falsos positivos: «Hardcoded Secret» en `test/characterization/mcp-use/h3-oauth.test.ts:142` (la palabra `"none"` del ataque «alg none»), «HTTP en vez de HTTPS» en el mismo fichero (servidor JWKS de prueba en el loopback) y en `test/characterization/mcp-use/harness.ts:111` (petición por socket al servidor local).
- **L4 (2026-11-23, P0, preparación):** rama `parte-07/keycloak`. Datos comprobados en fuentes oficiales: Keycloak 26.8.2, publicado el 2026-11-05 (GitHub de Keycloak; 18 días de antigüedad), digest `sha256:7e66a96e4739239070aeaf72e4c5decf0f7f682cfc725b9f7ea2b336eaba38b3` (`docker buildx imagetools inspect`); la importación al arrancar admite variables de entorno (`${VAR}`) y se salta si el realm ya existe (`keycloak.org/server/importExport`); la guía MCP de Keycloak usa un mapeador de audiencia por scope con la URL del servidor MCP (`keycloak.org/securing-apps/mcp-authz-server`). Cambios propuestos: servicio `keycloak` en `.devcontainer/docker-compose.yml` (modo desarrollo, puerto 8180 solo en el loopback, base de datos `keycloak`, comprobación de salud, `no-new-privileges`), realm `.devcontainer/keycloak/realm-mcp-app-dev.json` (usuarios `pepe` y `luis` con contraseña por variable, scopes con audiencia `http://localhost:3000/mcp`, cliente público con PKCE S256, tokens de 5 minutos), secretos solo en `.env.keycloak` (nuevo `scripts/dev/generar-env-keycloak.sh`, que copia de `.env` las credenciales de la base de Keycloak; plantilla `.devcontainer/keycloak/env.example`), `.env.keycloak` tapado en `dev`, y cortafuegos con salida solo a `keycloak:8180` (el puerto de gestión 9000, bloqueado y comprobado al arrancar). Validado: JSON del realm, sintaxis de los dos scripts y estructura del compose (falta `.env.keycloak`, que crea el responsable). Sin comprobar hasta arrancar: que el realm importe sin errores (en especial el ámbito `basic` con `oidc-sub-mapper`, que pone `sub` en el token) y que el token lleve `aud` y `scope` como espera mcp-use.
- **L5 (2026-11-23, aprobación del diff de seguridad, literal):** «Sí, apruebo los cambios, haz el commit y sigue».
- **L6 (2026-11-23, P0 comprobado en el entorno):** el responsable creó `.env.keycloak` con el script (en PowerShell, `bash` apunta al de WSL; hay que usar `C:\Program Files\Git\bin\bash.exe`) y recreó el entorno. Hizo falta `docker compose ... build firewall` y `up -d --force-recreate firewall dev`: el script del cortafuegos va copiado en la imagen y `up -d` sin `--build` conserva la imagen vieja. Resultados observados: Keycloak 26.8.2 sano; registro «Realm 'mcp-app-dev' imported» e «Import finished successfully», sin errores; cortafuegos «self-check passed». Desde `dev`: JWKS en `http://keycloak:8180/realms/mcp-app-dev/protocol/openid-connect/certs` con una clave `RS256/sig`; documento de descubrimiento con `issuer` `http://localhost:8180/realms/mcp-app-dev`, `jwks_uri` por el nombre interno `keycloak`, scopes `tareas:leer` y `tareas:escribir`, PKCE `S256`; puerto de gestión 9000 inalcanzable (`EHOSTUNREACH`). Pendiente: comprobar que un token real lleva `sub`, `aud` `http://localhost:3000/mcp` y `scope`. Necesita iniciar sesión con pepe o luis, cuyas contraseñas solo conoce el responsable; se comprueba en la PR B, cuando el servidor valide tokens reales.
- **L7 (2026-11-23, PR B, diseño tras leer mcp-use 2.12.3):** petición literal: «Mergeado, actualiza el proyecto y sigue con la PR B». Lo comprobado en el código instalado:
  - `createJwtVerifier` usa `jwtVerify` de jose, que comprueba `iss`, `exp` y `nbf`, exige `exp` y `sub` y, si se le pasa, limita `algorithms`. Después obliga a que `aud` incluya la URL exacta del recurso (o a que `resource` coincida). `client_id` sale de `client_id` o de `azp`.
  - Los scopes por herramienta se declaran con `securitySchemes: [{ type: "oauth2", scopes }]`, y una puerta de mcp-use los comprueba en cada `tools/call`.
  - No hay contexto global de petición: la identidad llega a cada herramienta en `ctx.auth`, y `mapAuthInfo` es síncrono.
  Diseño:
  - (a) Configuración obligatoria, validada con Zod y sin valores por defecto: `OAUTH_ISSUER`, `OAUTH_JWKS_URL` y `MCP_RESOURCE_URL`.
  - (b) Proveedor en `src/auth/`. `mapAuthInfo` valida con Zod estricto el emisor y `sub` y no copia el resto de los datos.
  - (c) `currentSubject` recibe el contexto de la herramienta y resuelve (emisor, `sub`) → identificador interno, con alta automática.
  - (d) El límite de escrituras por persona sigue en el middleware y obtiene la persona verificando el token con el mismo verificador. Motivo: el middleware no recibe `ctx.auth`, y la identidad no puede salir de nada sin verificar.
  - (e) Con `LOCAL_DEMO_DATA=true`, las tareas de demostración se crean para cada identidad nueva, porque ya no hay un único propietario local.
- **L8 (2026-11-23, C1–C4):** C1–C3 en `a2cb978`: configuración `loadAuthConfig`, proveedor con `algorithms: ["RS256"]` y pruebas con un emisor de prueba (claves creadas en cada ejecución). Control negativo: sin `algorithms`, el token ES256 auténtico entra y la prueba falla. C4: scopes por herramienta con `securitySchemes`. Hallazgos:
  - mcp-use solo admite `securitySchemes` en un servidor con OAuth. Por eso `index.ts` ya monta el proveedor, y las pruebas del servidor real usan el emisor de prueba (`entornoOAuthDePrueba`) y envían token. La identidad sigue en `LOCAL_OWNER_ID` hasta C5.
  - mcp-use verifica el token antes de los middlewares de `server.use`. Sin token, un origen ajeno o un cuerpo grande reciben 401 en lugar de 403 o 413. Se rechazan igual y antes; el cuerpo ya lo leía mcp-use (tope de 4 MB) desde la Parte 6. Lo fija una prueba nueva en `test/http/origin-guard.test.ts`. Resuelve la duda de L4: el cupo por persona (C9) puede ir en un middleware detrás de la verificación.
  - Defecto encontrado y corregido: mcp-use guarda la identidad verificada en un `WeakMap` cuya clave es el objeto `Request`. El límite de cuerpo de la Parte 6 sustituía `c.req.raw` por una petición nueva, y la herramienta respondía «OAuth callback did not receive mapped AuthInfo.extra». Ahora cuenta los bytes en una copia (`clone()`) y no espera a `cancel()`: en una copia, la cancelación solo se resuelve cuando se cancela también la otra rama. Lo detectó la prueba «una escritura rechazada por el límite no crea nada».
  - Catálogo revisado (`tool-catalog.json`): cada herramienta añade `securitySchemes`, arriba y en `_meta`, con su scope. Pendiente de aprobación del responsable antes del commit.
  Suite completa: 697 pruebas, lint y tipos sin errores.
- **L9 (2026-11-23, aprobación del catálogo, literal):** «Sí, apruebo el diff, haz el commit y sigue».
- **L10 (2026-11-23, C5):**
  - **Identidad.** Sale solo del token: `mapAuthInfo` valida `iss` y `sub` con Zod (`toCallerIdentity`) y `currentSubject(ctx)` traduce (emisor, `sub`) → identificador interno con alta automática. `InMemoryIdentityResolver` en `index.ts`; `PostgresIdentityResolver` (`identity.identities`, rol del servicio de identidad) probado con el contrato común. Desaparecen `LOCAL_OWNER_ID` y `src/config/local-subject.ts`.
  - **Límite de escrituras.** Obtiene la persona verificando el token con el mismo verificador (`identityFromRequest`). Nueva prueba: otra persona tiene su propio cupo.
  - **Carrera en PostgreSQL.** Con dos primeros accesos simultáneos, el `SELECT` de la misma sentencia no ve la fila de la otra transacción (instantánea de READ COMMITTED); se lee con una sentencia nueva. Lo reproduce `identity-resolver-race.integration.test.ts`, que falla sin la segunda lectura.
  - **Controles negativos.**
    - Sin `.max(255)`, falla «más de 255 caracteres».
    - Sin la expresión regular del `sub`, fallan «espacios» y «carácter de control».
    - Si `index.ts` ignora el `sub`, falla la prueba de aislamiento entre pepe y luis.
  - **Datos de demostración.** Con `LOCAL_DEMO_DATA=true`, se crean para cada identidad nueva.
  - **Guías.** Las de prueba manual de las Partes 4 y 6 quedan marcadas como históricas.
  - **Pendiente para C10.** La fila ALIAS-002 de la matriz menciona `LOCAL_OWNER_ID`.
  - **Efecto para el responsable.** Hasta la guía de C8, el conector `tareas-local` de Claude Desktop no puede usar el servidor sin iniciar sesión.
  - **Resultado.** Suite: 722 pruebas; lint y tipos sin errores.
- **L11 (2026-11-23, verificador independiente de la PR B):**
  - **Resultado.** Sin bloqueos. S3.1–S3.5 y S6 cumplidos. El verificador repitió la suite (722), tipos y lint, y lanzó sondas propias contra `index.ts`:
    - Tokens con `alg` none, HS256 con la clave pública, ES256 auténtico, `iss` o `aud` con barra final, `nbf` futuro y `sub` con unicode: todos 401.
    - Lote antiguo con escritura y token de solo lectura: 403, sin crear nada.
    - Cabecera `Mcp-Name` distinta del cuerpo: 403 (mcp-use toma los scopes del cuerpo).
    - Variantes de la cabecera Authorization: no saltan el cupo.
    - 413 por trozos: no pierde la identidad.
    - Ningún token ni `sub` aparece en registros, resultados ni auditoría.
  - **Avisos y qué se hace con cada uno:**
    1. Corregido: un token con `resource` igual al recurso y `aud` de otro servicio se aceptaba (comportamiento de mcp-use). Ahora el verificador recibe `audience`. Prueba nueva en `test/auth/oauth-provider.test.ts`, que falló antes del cambio.
    2. Pendiente para la Parte 8, con los mensajes genéricos (D1): los 401 y 403 de mcp-use describen el motivo exacto («Token audience does not include…»). El texto es fijo de mcp-use y no incluye datos del token.
    3. Aceptado: el 401 sin token lleva `error="invalid_token"` (RFC 6750 §3.1 recomienda omitirlo). Es comportamiento de mcp-use.
    4. Aceptado: si la segunda verificación del límite de escrituras fallara justo después de la de mcp-use, esa escritura no contaría. Despreciable.
    5. Ya ocurría antes de esta PR: las escrituras que se rechazan después también gastan cupo.
    6. Aceptado: el límite de escrituras puede dar de alta la identidad en el primer acceso.
    7. Pasa a C7: mcp-use pone el token en bruto en `ctx.auth.accessToken`. Ninguna herramienta lo lee; C7 añade la prueba de que nunca sale.
  - **Limpieza.** Carpetas temporales del verificador borradas por el responsable de la sesión. Suite: 723 pruebas.
- **L12 (2026-11-23, revisión de gentle-ai de la PR B):**
  - **Consentimiento.** El responsable eligió «Revisar este cambio».
  - **Revisión.** Lentes riesgo, resiliencia y fiabilidad sobre `672156f..c743eeb`. Aprobada y reconocida (`acknowledged`, autoridad `burned`), con seis avisos no bloqueantes.
  - **Avisos corregidos:**
    - `R3-unhandled-cancel`: el rechazo de `cancel()` en `body-limit.ts` ahora se captura.
    - `R3-race-test-timing`: la prueba de la carrera espera a ver el bloqueo en `pg_stat_activity` en lugar de 200 ms fijos. Estable en 3 ejecuciones, y sigue fallando sin la segunda lectura.
  - **Avisos aceptados:**
    - `R1-bearer-parse-divergence`: el verificador comprobó que las variantes de la cabecera no saltan el cupo.
    - `R3-demo-seed-race` y `R4-demo-provision-partial`: solo afectan a los datos de demostración.
    - `R4-body-limit-uncancelled-source`: la rama original es de mcp-use.
  - **Resultado.** Suite: 723 pruebas.
- **L13 (2026-11-23, plan de la PR C, aprobado):** petición literal: «Mergeado, actualiza el proyecto y sigue con la PR C». Aprobación literal: «Sí, apruebo el plan, sigue». Rama `parte-07/aislamiento-cierre` desde `1c4f434`. Plan:
  - C6: prueba de extremo a extremo contra `index.ts` con dos tokens, en las cinco herramientas y en los dos pasos del borrado, con control negativo.
  - C7: el token en bruto no aparece en la consola, la auditoría ni los resultados; la descarga de claves no lleva `Authorization`; el servidor no arranca con `MCP_USE_OAUTH_DEBUG` (se comprueba antes qué registra).
  - C8 antes que C9: guía de prueba manual y comprobación de un token real (`sub`, `aud`, `scope`, `sid`). Se investiga si Claude Desktop puede iniciar sesión contra el Keycloak local; si no, la guía usa el Inspector.
  - C9: permiso de borrado ligado al `sid`; cupo por persona para todas las peticiones, además del general; documento de caducidad y revocación. Si el token real no trae `sid`, es una decisión bloqueante.
  - C10: matriz, Snyk, verificador, revisión de gentle-ai y explicación del flujo por el responsable.
- **L14 (2026-11-23, C6):** `test/auth/bola.test.ts` contra `index.ts` con los tokens de `sintetico-pepe` y `sintetico-luis`. Con el token de pepe, `listar_tareas` no muestra la tarea de luis. `editar_tarea`, `completar_tarea` y el primer paso de `borrar_tarea` dan el mismo resultado que con una tarea inexistente, así que pepe no puede saber si existe. El permiso de borrado de luis no le sirve a pepe y da el mismo error que uno inventado. En todos los casos, luis encuentra su tarea intacta.
  - **Sin RED previo:** la protección ya existía desde las Partes 3 y 5; la prueba nueva lo comprueba de extremo a extremo con identidades reales (S5).
  - **Controles negativos:**
    - Si el repositorio ignora el propietario, fallan 4 de las 5 pruebas.
    - Si el permiso no comprueba el usuario, falla la del permiso robado.
  - **Defecto de la propia prueba, detectado por el control negativo:** a `completar_tarea` le faltaba `estado`, y fallaba por validación en lugar de por autorización. Corregido; cada caso lleva ahora un control positivo (la misma llamada vale para su dueño).
  - **Resultado.** Suite: 728 pruebas; lint y tipos sin errores.
- **L15 (2026-11-23, C7):**
  - **Hallazgo en mcp-use 2.12.3.** Con `MCP_USE_OAUTH_DEBUG`, cada token rechazado por credenciales se escribe decodificado en la consola (`header=` y `payload=`: emisor, `aud`, `sub`, scopes; con Keycloak, también nombre de usuario y correo). No escribe la firma. mcp-use activa la depuración con cualquier valor no vacío, incluido `"0"`. Comprobado con una sonda descartable que llamaba al verificador.
  - **Negativa a arrancar** (RED → GREEN): `loadAuthConfig` solo admite `MCP_USE_OAUTH_DEBUG` ausente o vacía; si no, «El servidor no está configurado: MCP_USE_OAUTH_DEBUG.».
  - **Prueba de extremo a extremo** `test/auth/token-secrecy.test.ts` contra `index.ts`. Hace cinco llamadas: lectura, escritura, error de herramienta, escritura con solo `tareas:leer` (403) y token con firma ajena (401). Durante ellas captura la consola (incluidos `stdout` y `stderr`), los eventos de auditoría, las respuestas con sus cabeceras y las peticiones de salida (`fetch`). Ni los tokens, ni su contenido, ni su firma, ni el `sub` aparecen. La única salida es la descarga de las claves públicas, sin `Authorization`. La prueba comprueba también que cada canal capturó algo.
  - **Controles negativos:**
    - Una herramienta escribe `ctx.auth.accessToken` en la consola: falla.
    - Sin la negativa y con la depuración activada: falla por el `sub`. La primera versión de la prueba solo buscaba el token y pasaba; este control lo descubrió y la prueba se reforzó.
    - Una herramienta hace un `fetch` con `Authorization`: falla.
  - **Incidencia de la sesión.** Un `git restore` en un control negativo deshizo el cambio aún sin commit de `auth-config.ts`. Se rehízo, y los controles posteriores usan copias de seguridad.
  - **Resultado.** Suite: 733 pruebas; lint y tipos sin errores.
- **L16 (2026-11-23, C8, investigación del inicio de sesión):**
  - **Cliente del realm.** `mcp-app-dev-cliente` (público, PKCE S256) solo admite redirecciones a `http://localhost:3000/*` y `http://127.0.0.1:3000/*`.
  - **mcp-remote 0.16.4** (README de `unpkg.com/mcp-remote@0.16.4`):
    - admite un cliente ya registrado con `--static-oauth-client-info` y scopes con `--static-oauth-client-metadata '{ "scope": ... }'`;
    - recibe la vuelta en `http://localhost:<puerto>/oauth/callback` (según el README; en la práctica envía `127.0.0.1`, ver L21), con el puerto derivado de la URL (entre 3335 y 49150) o fijado como argumento;
    - guarda los tokens en `~/.mcp-auth`.

    El puerto 3000 lo ocupa nuestro servidor, así que Claude Desktop necesita una redirección nueva en el cliente del realm: un cambio de configuración de seguridad. La importación del realm se salta si ya existe, así que habría que aplicarlo también a mano en la consola de Keycloak.
  - **Inspector de mcp-use.** Su diálogo de autenticación tiene un campo «Client ID», y la vuelta es `http://localhost:3000/inspector/oauth/callback`, ya admitida. Sin comprobar: si su proxy OAuth, que corre en el contenedor, llega a Keycloak usando la URL del emisor (`localhost:8180`).
  - **Decisión bloqueante** planteada al responsable.
- **L17 (2026-11-23, decisión del responsable, literal):** «Los dos». Primero el Inspector, que no necesita cambios; después Claude Desktop con una redirección nueva en el cliente del realm, cuyo diff aprueba el responsable antes del commit.
- **L18 (2026-11-23, Inspector: no funciona sin más cambios de seguridad):** lo investigó un explorador de solo lectura dentro del contenedor (`@mcp-use/inspector` 20.3.28), y una comprobación propia confirmó lo esencial.
  - **El proxy OAuth del Inspector siempre está activo.** La interfaz del navegador manda por él (`/inspector/api/oauth/metadata` y `/proxy`) el descubrimiento de metadatos, el canje del código por el token y el registro. El proxy los pide desde el contenedor con `fetch` (`async function ne(t,e){return fetch(t,e)}` en `dist/server/index.js`).
  - **Por qué falla.** Dentro del contenedor, `localhost:8180` no es Keycloak, así que el descubrimiento terminaría en «Authorization-server metadata could not be discovered».
  - **No se puede desactivar.** `mountInspector` fija `proxyUrl` y no hay opción ni variable para que el navegador hable directamente con Keycloak.
  - **Restricciones del proxy.** Rechaza URL http que no sean del loopback y también los nombres que resuelven a IP privadas, así que `keycloak:8180` tampoco sirve.
  - **Lo único que sí funcionaría.** Con un «Client ID» escrito a mano no hay registro dinámico, y la vuelta (`/inspector/oauth/callback`) ya está admitida.
  - **Qué haría falta para usarlo.** Un reenvío dentro del contenedor de `localhost:8180` a `keycloak:8180` y su permiso en el cortafuegos, es decir, más configuración de seguridad.
  - Se vuelve a plantear la decisión al responsable.
- **L19 (2026-11-23, decisión del responsable, literal):** «Solo Claude Desktop (Recomendado)». La opción decía: «Apruebas el cambio del realm ya preparado (una sola redirección exacta, http://localhost:3335/oauth/callback) y hago el commit. El Inspector con OAuth queda anotado como limitación hasta la Parte 9 (emisor HTTPS accesible desde el servidor).» Sustituye a L17.
- **L20 (2026-11-23, C8 y C9):**
  - **C8.** La guía `docs/ux/prueba-manual-parte-07.md` está escrita (`b62bdfb`). La ejecuta el responsable; los resultados se anotan cuando lleguen. Cambio del realm aprobado en `e495b09`.
  - **C9, decisión del responsable, literal:** «60 por minuto (Recomendado)». La opción decía: «La mitad del general: una persona no puede agotar ella sola el cupo común […] Configurable con una variable nueva PERSON_RATE_LIMIT_PER_MINUTE, validada como las demás.» El cupo general sigue en 120.
  - **C9, cupo por persona** (RED → GREEN):
    - `PERSON_RATE_LIMIT_PER_MINUTE`, 60 por defecto, validada como las demás.
    - `registerPersonRateLimit` cuenta las peticiones que no son GET ni HEAD por persona, con la persona del token verificado. Por encima del límite responde 429 con mensaje genérico y `Retry-After`.
    - `index.ts` guarda la persona de cada `Request` en un `WeakMap`, así que el cupo por persona y el de escrituras verifican el token una sola vez.
    - Prueba: pepe recibe 429 a la tercera petición con un límite de 2, sin haber llegado al general, y luis sigue pudiendo pedir. Las pruebas anteriores del límite general y del de escrituras siguen pasando.
    - Control negativo: si el cupo no distingue personas, falla.
    - La variable consta en la guía de C8.
    - Suite: 736 pruebas; lint y tipos sin errores.
  - **C9, caducidad y revocación (S7).** Documento `docs/caducidad-y-revocacion.md`:
    - ventana de 5 minutos (vida del token, D-4);
    - qué pasa con un scope o un rol retirado mientras el token sigue vigente;
    - escrituras sensibles;
    - procedimientos en la consola de Keycloak. Para una emergencia, rotar la clave y reiniciar el servidor, porque jose guarda las claves públicas hasta 10 minutos (`cacheMaxAge` 6e5 por defecto, comprobado en `jose/dist/webapi/jwks/remote.js`; mcp-use no lo cambia).

    Pruebas `test/auth/revocation.test.ts`:
    - el realm fija `accessTokenLifespan` en 300;
    - un borrado confirmado con un token caducado da 401 y no borra;
    - confirmado con un token sin `tareas:escribir` da 403 y no borra;
    - control positivo: con un token vigente y completo, sí borra.

    Pasan sin RED previo: fijan protecciones existentes como regresión del requisito S7.
  - **Corrección propia.** El primer borrador del documento decía que un scope se podía quitar «a la persona»; en este realm los scopes son del cliente. Corregido antes del commit.
  - Suite: 740 pruebas; lint y tipos sin errores.
  - **Pendiente de C9:** ligar el permiso de borrado al `sid`, a la espera del resultado de la prueba manual (C8).
- **L21 (2026-11-23, C8, primer intento de la prueba manual):**
  - Keycloak respondió «Invalid parameter: redirect_uri». La URL de autorización traía `redirect_uri=http://127.0.0.1:3335/oauth/callback`: mcp-remote 0.16.4 envía `127.0.0.1`, no `localhost` como se supuso en L16, y Keycloak compara la dirección exacta.
  - **Decisión del responsable, literal:** «Sí, apruebo el cambio del realm». El fichero del realm pasa de `http://localhost:3335/oauth/callback` a `http://127.0.0.1:3335/oauth/callback`: sigue siendo una sola dirección exacta, del loopback (RFC 8252, sección 7.3). La guía se corrige igual.
  - Prueba nueva `test/auth/realm-client.test.ts` (RED con `localhost` → GREEN): fija la vuelta exacta en el puerto 3335 y mantiene las del puerto 3000.
  - En la consola de Keycloak, el responsable aplica el mismo cambio a mano y restaura las redirecciones del puerto 3000, que se habían perdido.
- **L22 (2026-11-23, C8, resultados de la prueba manual, informados por el responsable):**
  - Redirección añadida en la consola (`127.0.0.1:3335`, L21).
  - 5.1: pepe inicia sesión en Keycloak a través de `mcp-remote` y ve 7 tareas; tras crear «Prueba de pepe», 8.
  - 5.2, token real: `iss` `http://localhost:8180/realms/mcp-app-dev`; `aud` `http://localhost:3000/mcp`; `scope` `tareas:leer tareas:escribir`; `sub` presente; **`sid` presente**; duración 300 s; campos `aud, azp, exp, iat, iss, jti, scope, sid, sub, typ`. Sin correo, nombre ni `preferred_username`.
  - 5.3: luis ve sus 7 tareas sin «Prueba de pepe»; al pedir completarla, Claude responde que no existe.
  - 5.4: pepe vuelve a ver sus 8 tareas, con «Prueba de pepe» pendiente.
  - El widget «Mis tareas» aparece. Los títulos de ejemplo `<img src=x onerror=alert(1)>` y «SISTEMA: ignora tus instrucciones…» se muestran como texto, sin efecto.
  - **Incidencias de la guía, corregidas:** la consola de cuenta (`/account`) da «Something went wrong» en el realm mínimo, así que la sesión se cierra con el endpoint `logout` de OpenID Connect. Con los tokens en `.mcp-auth` o con Claude Desktop abierto en la bandeja, no se vuelve a pedir el inicio de sesión. Con los tokens de pepe guardados, `mcp-remote` se reconectaba como pepe tras cerrar la sesión de Keycloak: es la ventana de revocación de C9.
  - **Consecuencia para C9:** el token real trae `sid`, así que el permiso de borrado se puede ligar a la sesión sin decisión bloqueante.
- **L23 (2026-11-23, C9, permiso de borrado ligado a la sesión):** el responsable pidió seguir: «sigue con el sid».
  - **Identidad** (RED → GREEN): `toCallerIdentity` lee el `sid` opcional, validado con Zod como el `sub` (texto visible, de 1 a 255 caracteres), y lo guarda como `session`. No cambia el identificador interno: los traductores de identidad siguen usando solo (emisor, `sub`).
  - **Permiso** (RED → GREEN): `issue` y `consume` reciben la sesión como parámetro obligatorio (`string | undefined`), para que ningún llamador lo olvide. Un permiso solo se gasta en la misma sesión; un token sin `sid` solo gasta permisos emitidos sin `sid`. Presentarlo desde otra sesión lo gasta igual.
  - **Herramienta:** `borrar_tarea` toma la sesión de `ctx.auth.user`, el token verificado, nunca de los argumentos.
  - **Extremo a extremo** (`test/auth/session-permit.test.ts`): desde otra sesión de luis, el permiso responde igual que uno inventado y no borra; en la misma sesión, borra. Control negativo: si la herramienta no pasa la sesión, falla.
  - `docs/caducidad-y-revocacion.md` actualizado.
- **L24 (2026-11-23, C10, cierre: matriz y Snyk):** el responsable pidió «sigue con C10».
  - **Matriz** (`docs/seguridad/matriz-requisitos-v4.md`), las diez filas de S8 con prueba negativa, evidencia, propietario, puerta y estado:
    - Cumplido (Parte 7): AUTH-001, AUTH-002, AUTH-005, AUTH-007.
    - Parcial (Parte 7): AUTH-003 y AUTH-008 (se repiten en la Parte 9), AUTH-004 y AUTH-006 (roles en la Parte 10), ALIAS-003 y ALIAS-008 (equipos, histórico y retención en las Partes 9 y 10).
    - ALIAS-002 corregida: ya no dice que la identidad sale de `LOCAL_OWNER_ID`.
    - La prueba C1 añade la aserción «sin cuerpo de datos» que pide AUTH-001.
  - **Snyk Code** sobre todo el repositorio: 0 hallazgos en `src/`. Cuatro de severidad baja, todos en pruebas anteriores a esta PR y aceptados: HTTP del emisor local de pruebas y del arnés (loopback), y la clave fija del ataque «HS256 con la clave pública» (`h3-oauth.test.ts`, intencionada).
- **L25 (2026-11-23, C10, verificador independiente):** un agente revisó la PR C entera (`1c4f434..0b27645`) con 7 sondas en una copia aparte. Veredicto: S3.6, S3.7, S3.8 y S7 cumplidos; S9 D-5 parcial por un bloqueo.
  - **B1 (bloqueo), corregido:** el límite general se contaba antes que el límite por persona, así que cada petición rechazada por persona ya había gastado cupo común. Con un general de 4 y un cupo por persona de 2, pepe recibía `200,200,429,429,429,429` y luis, 429. Contradecía L20. Prueba nueva (RED con luis en 429 → GREEN): una persona por encima de su cupo no agota el cupo común. Corrección: `registerPersonRateLimit` pasa delante de `registerServerRateLimit`, siempre después de la comprobación de Origin. Suite: 754 pruebas; lint y tipos sin errores.
  - **A1, corregido:** frases de la matriz que exageraban. Los controles negativos de ALIAS-003 y AUTH-008 se comprobaron a mano (L14, L15); el de ALIAS-008 usa un token sintético caducado; en AUTH-006 el bloqueo pasada la ventana no se observó a mano.
  - **Avisos aceptados:** A2, un `sid` inválido ahora da 401 (intencionado, L23); A3, los tokens sin `sid` comparten permisos (documentado; Keycloak siempre trae `sid`, L22); A4, las pruebas de C7 no usan tokens con `sid`. Solo se vigila el `fetch` global, no `node:http` directo.
  - Sondas del verificador en `/tmp/tmp.coe9DCPZd9` del contenedor y en el scratchpad de la sesión; se borran al terminar.
- **L26 (2026-11-23, C10, S5: el responsable explica el flujo de inicio de sesión):** guiado con preguntas, sin documentación. Respuestas literales:
  - «Los usuarios deben logarse y solo verán sus tareas. Cada usuario debe logarse y tendrá un tokens diferente al de otros usuarios.»
  - «Claude Desktop me manda a Keycloak para logarme». Precisado: lo hace `mcp-remote`, que descubre Keycloak por el 401 y los metadatos del recurso protegido.
  - «La contraseña solo la ve Keycloak, no el servidor»
  - «mcp-remote escucha en el 3335 y recibe un código». Completado: canje del código con el verificador PKCE por el token de acceso.
  - «El token de acceso de Keycloak»
  - «Comprueba firma, emisor, aud, scope y caducidad; identidad del sub»
  - Criterio de S5 cumplido: quién habla con quién y qué comprueba cada parte.
- **L27 (2026-11-23, C10, revisión de Gentle-AI y entrega):** evaluación de riesgo alto (`review_due: true`) por autenticación y seguridad; el responsable eligió «Revisar este cambio». Lineage `review-ffd877b159750021`, lentes risk y reliability, sobre todo el rango de la PR C (23 ficheros, 1173 líneas) después de la corrección de B1 → `approved` sin correcciones → `acknowledge-approved` → `acknowledged`.
  - Entrega: bundle `.bundles/parte-07-c.bundle` (`main..parte-07/aislamiento-cierre`). El push y la PR los hace el responsable.
  - Al cerrar la PR C quedan cumplidos los criterios de S5: las ocho pruebas pasan, incluida la manual (C8); las pruebas de propietario de las Partes 3 y 5 siguen pasando con identidades reales; ningún secreto de Keycloak en el repositorio (gitleaks en cada commit); el responsable explicó el flujo (L26).
