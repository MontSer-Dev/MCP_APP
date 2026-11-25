# Revisión ASVS nivel 1

> **Actualizado tras A3, A4 y B1 (2026-11-25).** Se han revaluado las filas que dependían de esas tareas y de B2: endurecimiento del borde (`0e1985e`, `test/deploy/borde.test.ts`), monitorización (`784ba18`, corrección de privacidad `fd04627`), prueba de carga (`572fe80`, `docs/seguridad/carga-parte-09.md`; `e0f3c31`), Dependabot y caché de Trivy (`9c6ce68`). El recuento y la lista de huecos del resumen ya reflejan los cambios. Filas afectadas: 2.1.1, 2.1.2, 2.1.7, 2.1.9, 2.1.10, 2.2.1, 5.5.3, 7.1.1, 7.1.2, 9.1.1, 9.1.2, 9.1.3, 11.1.2, 11.1.4, 12.1.1, 14.2.1, 14.4.2 a 14.4.6 y 14.5.1.

**Origen (Plan V5, Parte 9, tarea 2):** «Revisar la lista ASVS nivel 1 punto por punto y documentar el estado de cada requisito aplicable.» Paso 2 del prompt: «Prepara docs/asvs-nivel1.md con los requisitos aplicables a este proyecto y, para cada uno, dónde se cumple (fichero o prueba) o qué falta.» Criterio de aceptación: «La revisión ASVS nivel 1 está documentada.»

**Versión:** OWASP ASVS 4.0.3, la misma que la revisión de la Parte 6 (`docs/seguridad/asvs-parte-06.md`). La lista de requisitos de nivel 1 (128) se tomó el 2026-11-25 del CSV oficial de la etiqueta `v4.0.3` en `github.com/OWASP/ASVS`. Los identificadores se escriben sin la «V» inicial, como en la Parte 6. Las descripciones son paráfrasis, no el texto literal.

**Fecha:** 2026-11-25. **Alcance:** el servidor MCP (`src/`), el widget (`views/`), la producción local (`deploy/`: Caddy, Keycloak y PostgreSQL), los scripts de despliegue y copias, y la CI. El capítulo V1 no tiene requisitos de nivel 1.

**Contexto que explica muchos «No aplica»:**

- El servidor no sirve páginas HTML propias. El HTML del widget viaja dentro del protocolo MCP y lo pinta el host en su propio iframe (`/` responde 404).
- El inicio de sesión, las contraseñas y las sesiones del navegador son de Keycloak. La aplicación no guarda sesiones ni cookies: solo valida tokens Bearer (`docs/caducidad-y-revocacion.md`).
- No hay subida ni descarga de ficheros, ni XML, ni correo, ni LDAP, ni plantillas en el servidor.

**Cómo leerlo:**

- **Cumple:** hay evidencia en el repositorio (fichero o prueba) o una prueba manual registrada en el log de una parte.
- **Parcial:** cumple en parte, o no se pudo comprobar del todo. La última columna dice qué falta o qué no está verificado.
- **No cumple:** el control no existe.
- **No aplica:** el proyecto no tiene la función a la que se refiere el requisito. Se da el motivo.

La columna «Qué falta / justificación» nombra la tarea de la Parte 9 que cerraría el hueco (A3, A4, B1, B2, B3, C2 o C3) o dice «riesgo residual» si ninguna tarea de esta parte lo cubre.

## V2. Autenticación

Todo este capítulo lo resuelve Keycloak 26.8.2 con el realm `deploy/keycloak/realm-mcp-app.json`. En esta etapa solo hay dos usuarios sintéticos (pepe y luis) con contraseñas aleatorias de 48 caracteres hexadecimales (`openssl rand -hex 24` en `scripts/deploy/generar-env-produccion.sh`).

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 2.1.1 | Contraseñas de al menos 12 caracteres | Cumple | `passwordPolicy` con `length(12)` en `deploy/keycloak/realm-mcp-app.json` (A4, `0e1985e`); `test/deploy/borde.test.ts`, «política de contraseñas: de 12 a 128 caracteres, distinta del usuario y del correo». Justificación en `docs/configuracion.md`, «Realm de producción». | En la producción local, el realm importado solo cambia al recrear el volumen de Keycloak (L14 de la Parte 9). |
| 2.1.2 | Se admiten 64 caracteres y se rechazan más de 128 | Cumple | `maxLength(128)` en la misma `passwordPolicy`, sin otro tope inferior (misma prueba que 2.1.1). | Igual que 2.1.1: se aplica al recrear el volumen de Keycloak. |
| 2.1.3 | No se truncan las contraseñas | Parcial | Keycloak calcula el hash de la contraseña completa (comportamiento del producto). | No comprobado en este repositorio. Riesgo residual. |
| 2.1.4 | Se admite cualquier carácter Unicode imprimible | Parcial | Sin reglas de composición en el realm. | No comprobado con emojis ni espacios. Riesgo residual. |
| 2.1.5 | El usuario puede cambiar su contraseña | Parcial | Caddy solo bloquea `/auth/admin*` y `/auth/realms/master*` (`deploy/Caddyfile`), así que la consola de cuenta del realm `mcp-app` es accesible. | No se ha probado el cambio de contraseña desde la consola de cuenta. Riesgo residual. |
| 2.1.6 | El cambio de contraseña pide la actual y la nueva | Parcial | Igual que 2.1.5: lo gestiona la consola de cuenta de Keycloak. | No comprobado. Riesgo residual. |
| 2.1.7 | Se comparan las contraseñas con una lista de contraseñas filtradas | No cumple | La `passwordPolicy` (A4) solo añade `notUsername` y `notEmail`, que impiden usar el nombre de usuario o el correo, pero no comparan con una lista. No hay `passwordBlacklist`. | Necesita añadir un fichero de contraseñas a la imagen de Keycloak (`docs/configuracion.md`, «Realm de producción»). Riesgo residual: decidir en C3, antes de la Parte 10. |
| 2.1.8 | Indicador de fortaleza de la contraseña | No cumple | El tema de Keycloak no lo trae y no se ha añadido. | Riesgo residual (bajo: sin registro abierto ni cambios frecuentes). |
| 2.1.9 | Sin reglas de composición (mayúsculas, números, símbolos) | Cumple | La `passwordPolicy` del realm (A4) solo tiene longitud, `notUsername` y `notEmail`: sin `upperCase`, `digits` ni `specialChars`. | — |
| 2.1.10 | Sin rotación periódica ni historial obligatorio | Cumple | La `passwordPolicy` no incluye `forceExpiredPasswordChange` ni `passwordHistory` (`deploy/keycloak/realm-mcp-app.json`). | — |
| 2.1.11 | Se permite pegar y usar gestores de contraseñas | Parcial | El formulario es el de Keycloak, sin cambios propios. | No comprobado a mano. Riesgo residual. |
| 2.1.12 | Opción de ver temporalmente la contraseña | Parcial | Formulario estándar de Keycloak. | No comprobado a mano. Riesgo residual. |
| 2.2.1 | Defensas contra fuerza bruta y relleno de credenciales | Cumple | `bruteForceProtected: true` en `deploy/keycloak/realm-mcp-app.json`. Además, cupos de la aplicación (`test/http/rate-limit.test.ts`). | Ninguna prueba automática fija el ajuste del realm. B1 (`784ba18`) añade el aviso de fallos de autenticación: el vigilante cuenta los 401 de `/mcp`, `token_rechazado` y `LOGIN_ERROR` de Keycloak (`test/monitorizacion/senales.test.ts`, «autenticación suma 401 y token_rechazado, y dispara en 10 y no en 9» e «inicios de sesión fallidos dispara en 5 y no en 4»). Pendiente del responsable: la prueba controlada de alertas y el registro de la tarea programada (`docs/monitorizacion.md`, secciones 4.3 y 5). |
| 2.2.2 | Autenticadores débiles (SMS, correo) solo como factor secundario | Cumple | El realm solo usa contraseña: no hay OTP por SMS ni por correo. | — |
| 2.2.3 | Avisos seguros tras cambios en los datos de autenticación | No cumple | Keycloak no tiene correo configurado y los usuarios son sintéticos (`@example.invalid`). | Riesgo residual: con usuarios reales (Parte 10) hace falta un canal de avisos. |
| 2.3.1 | Contraseñas iniciales aleatorias, de un solo uso y que caducan pronto | Parcial | Aleatorias de 48 caracteres, en un fichero con permisos 600 fuera del repositorio (`test/deploy/produccion-local.test.ts`, «crea el fichero fuera del repositorio, con permisos 600 y sin mostrar valores»). | Las credenciales del realm son `temporary: false`: no obligan a cambiarla en el primer inicio ni caducan. Riesgo residual (usuarios sintéticos). |
| 2.5.1 | El secreto inicial no se envía en claro al usuario | Cumple | El generador no muestra los valores y los deja en un fichero local con permisos 600 (prueba citada en 2.3.1). | — |
| 2.5.2 | Sin pistas de contraseña ni preguntas secretas | Cumple | Keycloak no las usa y el realm no las configura. | — |
| 2.5.3 | La recuperación no revela la contraseña actual | No aplica | `resetPasswordAllowed: false`: no hay recuperación de contraseña. | — |
| 2.5.4 | Sin cuentas compartidas ni por defecto («root», «admin») | Parcial | Las cuentas de la aplicación son personales. La base usa cuatro roles distintos (`test/deploy/produccion-local.test.ts`, «cuatro roles distintos…»). | El administrador inicial de Keycloak se llama `admin` (`scripts/deploy/generar-env-produccion.sh`), con contraseña aleatoria y en el realm master, que no se sirve hacia fuera. Riesgo residual. |
| 2.5.5 | Aviso al usuario cuando cambia un factor de autenticación | No cumple | Igual que 2.2.3: sin correo. | Riesgo residual (Parte 10). |
| 2.5.6 | Recuperación segura de la cuenta | No aplica | `resetPasswordAllowed: false`: la recuperación la hace un administrador en Keycloak. | — |
| 2.7.1 | No ofrecer por defecto autenticadores fuera de banda en claro (SMS) | No aplica | No hay autenticación fuera de banda. | — |
| 2.7.2 | Los códigos fuera de banda caducan a los 10 minutos | No aplica | Igual que 2.7.1. | — |
| 2.7.3 | Los códigos fuera de banda son de un solo uso | No aplica | Igual que 2.7.1. | — |
| 2.7.4 | Canal seguro e independiente para el fuera de banda | No aplica | Igual que 2.7.1. | — |
| 2.8.1 | Las OTP basadas en tiempo tienen caducidad | No aplica | El realm no usa OTP. | — |

## V3. Gestión de sesiones

El servidor no guarda sesiones: valida en cada petición un token Bearer firmado por Keycloak (`docs/caducidad-y-revocacion.md`). Las sesiones y cookies del navegador son de Keycloak.

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 3.1.1 | Los tokens nunca van en la URL | Cumple | El token viaja en la cabecera `Authorization` (`src/auth/request-identity.ts`; `test/auth/oauth-provider.test.ts`). Ninguna ruta acepta tokens por parámetro. | — |
| 3.2.1 | Token de sesión nuevo al autenticarse | No aplica | La aplicación no tiene sesión propia. Cada inicio de sesión en Keycloak emite tokens nuevos. | — |
| 3.2.2 | Tokens con al menos 64 bits de entropía | Cumple | Son JWT firmados con RS256 y se verifica la firma (`src/auth/oauth-provider.ts`, `algorithms: ["RS256"]`; `test/auth/oauth-provider.test.ts`, C3). No se pueden adivinar ni fabricar. | — |
| 3.2.3 | Los tokens solo se guardan en el navegador de forma segura | Cumple | El widget no usa `localStorage`, `sessionStorage`, IndexedDB ni cookies (búsqueda en `views/` y `src/`). Los tokens los guarda el cliente (`mcp-remote`), no la aplicación. | — |
| 3.3.1 | Cerrar sesión o caducar invalida el token | Parcial | `docs/caducidad-y-revocacion.md`: tras cerrar la sesión en Keycloak, el token vale como mucho 5 minutos (D-4). `test/auth/revocation.test.ts`: un token caducado da 401 sin efectos. | Ventana de 5 minutos aceptada en la Parte 7, sin introspección. Riesgo residual (se acepta en C3). |
| 3.3.2 | Reautenticación periódica | Cumple | `ssoSessionIdleTimeout: 1800` y `ssoSessionMaxLifespan: 36000` en `deploy/keycloak/realm-mcp-app.json`; tokens de 300 s. | La prueba de la vida del token (`test/auth/revocation.test.ts`) lee el realm de desarrollo; el de producción tiene el mismo valor, sin prueba propia. |
| 3.4.1 | Cookies de sesión con `Secure` | No aplica | La aplicación no pone cookies. | Las cookies de Keycloak se revisaron con ZAP (`docs/seguridad/zap-parte-09.md`, sección 4). |
| 3.4.2 | Cookies de sesión con `HttpOnly` | No aplica | Igual que 3.4.1. | ZAP marca una cookie de Keycloak sin `HttpOnly`: justificado como diseño de Keycloak (zap-parte-09, sección 4). |
| 3.4.3 | Cookies de sesión con `SameSite` | No aplica | Igual que 3.4.1. | ZAP marca cookies de Keycloak con `SameSite=None`: justificado (OIDC entre sitios). |
| 3.4.4 | Cookies con el prefijo `__Host-` | No aplica | Igual que 3.4.1. | — |
| 3.4.5 | Atributo `path` restringido si se comparte dominio | No aplica | Igual que 3.4.1. | — |
| 3.7.1 | Sesión completa o verificación adicional antes de operaciones sensibles | Cumple | El borrado necesita confirmación en el widget, un permiso de un solo uso ligado a la sesión (`sid`) y el scope `tareas:escribir` vigente (`test/mcp/delete-task.test.ts`, `test/auth/session-permit.test.ts`, `test/auth/revocation.test.ts`). | — |

## V4. Control de acceso

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 4.1.1 | El control de acceso se aplica en el servidor | Cumple | Política central en `src/security/authorization.ts`, llamada por el dominio (`src/domain/task-service.ts`). Pruebas: `test/security/authorization.test.ts` y `test/domain/task-access.test.ts`. | — |
| 4.1.2 | Los usuarios no pueden manipular los atributos usados para autorizar | Cumple | La identidad sale del token verificado, nunca de los argumentos: `test/server-composition.test.ts` («un argumento con otro propietario se rechaza (contrato estricto) y no crea nada») y `test/auth/caller-identity.test.ts`. | Los roles llegan en la Parte 10. |
| 4.1.3 | Mínimo privilegio | Cumple | Scopes por herramienta (`test/auth/tool-scopes.test.ts`). En la base, la aplicación no puede borrar filas ni leer identidades (`test/deploy/produccion-local.test.ts`, «la aplicación solo lee, inserta y actualiza (sin DELETE)»; `test/persistence/schema.integration.test.ts`). | — |
| 4.1.5 | El control de acceso falla de forma segura, también ante excepciones | Cumple | Denegar por defecto: acción desconocida y sujeto vacío (`test/security/authorization.test.ts`). Con la política denegando, no se crea ni se lista nada (`test/domain/task-access.test.ts`, POL-001). | — |
| 4.2.1 | Protección contra referencias directas inseguras (IDOR) | Cumple | `test/auth/bola.test.ts`: con el token de pepe, ninguna herramienta lee ni modifica tareas de luis. ZAP lo repitió contra el entorno de pruebas (zap-parte-09, sección 3). | — |
| 4.2.2 | Protección anti-CSRF | Cumple | La API se autentica con token Bearer en cabecera, no con cookies. Además, la cabecera `Origin` se valida contra una lista (`src/http/origin-guard.ts`; `test/http/origin-guard.test.ts`). | — |
| 4.3.1 | Las interfaces de administración usan MFA | Parcial | La consola de Keycloak y el realm master responden 403 desde fuera (`deploy/Caddyfile`; `test/deploy/produccion-local.test.ts`, «bloquea la consola de administración…»). | El administrador de Keycloak no tiene MFA. Mitigado porque la consola no se sirve hacia fuera. Riesgo residual. |
| 4.3.2 | Sin listado de directorios ni ficheros de metadatos (`.git`, `.DS_Store`) | Cumple | Caddy no sirve ficheros (`reverse_proxy` sin `file_server`). La imagen excluye `.git`, `.env` y `test` (`test/deploy/docker-image.test.ts`, «.dockerignore»). | — |

## V5. Validación, saneamiento y codificación

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 5.1.1 | Defensa contra contaminación de parámetros HTTP | Cumple | Las herramientas solo reciben argumentos del cuerpo JSON-RPC, validados con esquemas Zod estrictos (`src/mcp/contracts.ts`). No se leen parámetros de la URL ni de cookies. | — |
| 5.1.2 | Protección contra asignación masiva | Cumple | `strictObject` rechaza cualquier campo extra (`test/mcp/contracts.test.ts`, campos `propietario`, `usuario_id`, `tecnico_id`). | — |
| 5.1.3 | Validación positiva (listas permitidas) de toda entrada | Cumple | Enumerados cerrados, UUID y longitudes en `src/mcp/contracts.ts`. Cabeceras `Host` y `Origin` contra listas (`test/http/host-guard.test.ts`, `test/http/origin-guard.test.ts`). | — |
| 5.1.4 | Datos estructurados con tipos y esquema | Cumple | `src/mcp/contracts.ts` y `test/mcp/contracts.test.ts`. La configuración también se valida con Zod (`test/config/server-config.test.ts`). | — |
| 5.1.5 | Redirecciones solo a destinos permitidos | Cumple | La aplicación no redirige (búsqueda en `src/`). El cliente de Keycloak solo admite una URL de vuelta exacta (`test/deploy/produccion-local.test.ts`, «el cliente es público y solo admite la vuelta de mcp-remote»). | — |
| 5.2.1 | HTML de editores WYSIWYG saneado | No aplica | No hay editores de texto enriquecido: títulos y descripciones son texto plano. | — |
| 5.2.2 | Datos no estructurados saneados (caracteres y longitud) | Cumple | Título recortado, de 1 a 120 caracteres, y descripción de hasta 1000 (`src/domain/task-rules.ts`). Los caracteres de control y de dirección se muestran literales y aislados (`test/views/lista-tareas/task-list-abuse.test.tsx`). | — |
| 5.2.3 | Saneamiento antes de enviar correo (SMTP/IMAP) | No aplica | La aplicación no envía correo. | — |
| 5.2.4 | Sin `eval()` ni ejecución dinámica de código | Cumple | Sin `eval` ni `new Function` en `src/` ni en `views/`. Semgrep analiza el código en la CI (`.github/workflows/ci.yml`, job `semgrep`). | — |
| 5.2.5 | Protección contra inyección de plantillas | Cumple | No hay motor de plantillas. La carga `${7*7}{{7*7}}` se guardó literal en el análisis de ZAP (zap-parte-09, sección 3). | — |
| 5.2.6 | Protección contra SSRF | Cumple | Ninguna herramienta acepta URLs. Las únicas peticiones salientes son la descarga de claves públicas (JWKS, URL de configuración) y la comprobación de salud a `127.0.0.1` (`src/healthcheck.ts`); `test/auth/token-secrecy.test.ts` instrumenta todo `fetch`. | — |
| 5.2.7 | SVG con scripts saneado | No aplica | No se aceptan imágenes ni SVG. | — |
| 5.2.8 | Markdown, CSS u otro lenguaje con scripts saneado | Cumple | El widget muestra el Markdown y los enlaces `javascript:` como texto literal (`test/views/lista-tareas/task-list-abuse.test.tsx`). | — |
| 5.3.1 | Codificación de salida adecuada al contexto | Cumple | React escapa el texto. El detector `src/security/unsafe-html-sinks.ts` prohíbe `innerHTML`, `dangerouslySetInnerHTML`, `srcdoc` y otras vías (`test/security/unsafe-html-sinks.test.ts`). | — |
| 5.3.2 | La codificación conserva el juego de caracteres y Unicode | Cumple | El título va en `<bdi>` y los caracteres de control se ven literales (`test/views/lista-tareas/task-list-abuse.test.tsx`). Respuestas JSON en UTF-8. | — |
| 5.3.3 | Escape contra XSS reflejado, almacenado y DOM | Cumple | Las mismas evidencias que 5.3.1 y 5.2.8, y la CSP del widget sin dominios externos (`test/mcp/list-tasks.test.ts`, prueba 3). | — |
| 5.3.4 | Consultas a la base parametrizadas | Cumple | Todas las consultas usan `$1`, `$2`… (`src/persistence/postgres-task-repository.ts`). `test/persistence/task-repository-contract.ts`: «guarda literalmente un título y una descripción con inyección SQL, y la tabla sigue intacta». | La regla de inyección SQL de ZAP no llegó a ejecutarse (zap-parte-09, sección 5). Riesgo residual (C3). |
| 5.3.5 | Escape específico donde no haya consultas parametrizadas | No aplica | No hay SQL construido por interpolación (ver 5.3.4). | — |
| 5.3.6 | Protección contra inyección JSON y evaluación de expresiones | Cumple | Las respuestas se serializan con el SDK y nunca se evalúa JSON (ver 5.2.4 y 5.5.4). | — |
| 5.3.7 | Protección contra inyección LDAP | No aplica | No hay LDAP. | — |
| 5.3.8 | Protección contra inyección de comandos del sistema | Cumple | Ningún camino de petición ejecuta procesos. El único `spawnSync` es la puerta de auditoría de la CI (`src/security/audit-gate-cli.ts`), con argumentos fijos. | La regla de comandos de ZAP no se ejecutó (zap-parte-09, sección 5). Riesgo residual (C3). |
| 5.3.9 | Protección contra inclusión de ficheros locales o remotos (LFI/RFI) | No aplica | Ninguna entrada se usa como ruta ni como URL de fichero. | — |
| 5.3.10 | Protección contra inyección XPath o XML | No aplica | El servidor no procesa XML (sin dependencias de XML en `package.json`). | — |
| 5.5.1 | Objetos serializados con integridad o cifrados | No aplica | No se deserializan objetos del cliente, solo JSON validado. Los tokens van firmados (ver 3.2.2). | — |
| 5.5.2 | Analizadores XML restringidos (sin XXE) | No aplica | Sin XML (ver 5.3.10). | — |
| 5.5.3 | Deserialización de datos no fiables evitada o protegida | Cumple | El cuerpo se analiza como JSON y se valida con Zod antes de usarlo (`src/mcp/contracts.ts`). Cuerpo máximo de 64 KB (`test/http/body-limit.test.ts`) y, antes, 128 KiB en el borde (ver 12.1.1). | — |
| 5.5.4 | `JSON.parse` en lugar de `eval` para JSON | Cumple | Sin `eval` en el código (ver 5.2.4). Los únicos `JSON.parse` propios están en la herramienta de la CI (`src/security/audit-gate-cli.ts`). | — |

## V6. Criptografía almacenada

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 6.2.1 | Los módulos criptográficos fallan de forma segura (sin oráculo de relleno) | Cumple | La aplicación no implementa criptografía propia. La verificación de tokens fija RS256 y rechaza con 401 cualquier token inválido, sin efectos (`src/auth/oauth-provider.ts`; `test/auth/oauth-provider.test.ts`, C3). Las copias usan gpg con cifrado autenticado (`deploy/copias/copia.sh`). | — |

## V7. Errores y registros

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 7.1.1 | No registrar credenciales ni datos de pago | Cumple | El registro interno guarda el tipo de error y la traza, nunca el mensaje ni los argumentos (`src/observability/internal-log.ts`; `test/mcp/tool-errors.test.ts`, C8). Ni el token ni el `sub` aparecen en consola, auditoría, respuestas ni peticiones salientes (`test/auth/token-secrecy.test.ts`, C7). gitleaks en la CI. El registro de peticiones de mcp-use queda fijado en `info` (`index.ts`) y producción no arranca con otro `MCP_USE_LOG_LEVEL`, porque `debug` y `trace` vuelcan entradas, salidas y cuerpos (`src/config/production-config.ts`; `test/config/production-config.test.ts`, «en producción rechaza MCP_USE_LOG_LEVEL = %s»; B1, `784ba18`). | — |
| 7.1.2 | No registrar otros datos sensibles | Cumple | La auditoría guarda el identificador interno, sin título ni descripción (`test/mcp/write-audit.test.ts`, «ninguna entrada guarda el título ni la descripción de la tarea»). Una auditoría fallida ya no copia el `subject` al registro interno (`fd04627`; misma prueba, «el registro interno de una auditoría fallida no lleva el subject…»). El evento `limite_superado` solo nombra el límite (`test/http/rate-limit.test.ts`). | Los registros de Keycloak se revisan en `docs/privacidad/matriz-proveedores.md`. Las líneas `LOGIN_ERROR` de Keycloak llevan nombre de usuario e IP y ningún servicio rota sus registros: la rotación y su plazo están pendientes del responsable (`docs/monitorizacion.md`, sección 1.2 y cambio 6). |
| 7.4.1 | Mensaje genérico ante errores inesperados, con referencia para soporte | Cumple | «Ha ocurrido un error. Inténtalo de nuevo más tarde.» con una referencia UUID que también va al registro interno (`src/mcp/tool-errors.ts`; `test/mcp/tool-errors.test.ts`, C8). | — |

## V8. Protección de datos

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 8.2.1 | Cabeceras que impiden guardar datos sensibles en la caché del navegador | Cumple | `Cache-Control: no-store` en las respuestas propias, también en los rechazos y en el streaming (`src/http/cache-headers.ts`; `test/http/cors-cache.test.ts`, «cabeceras de caché»). | — |
| 8.2.2 | Sin datos sensibles en el almacenamiento del navegador | Cumple | El widget no usa ningún almacenamiento del navegador (búsqueda en `views/`). | — |
| 8.2.3 | Los datos autenticados se borran del cliente al terminar la sesión | Parcial | El widget no guarda nada propio. | Lo que el host guarde de las respuestas (caché del host, PRIV-002) se comprueba en el laboratorio (C2) y se cierra en C3. |
| 8.3.1 | Datos sensibles en el cuerpo o en cabeceras, nunca en la URL | Cumple | Los argumentos van en el cuerpo JSON-RPC y el token en `Authorization` (ver 3.1.1). | — |
| 8.3.2 | Los usuarios pueden borrar o exportar sus datos | Parcial | Cada persona lista sus tareas (hasta 100 por respuesta, con filtros) y las borra (`test/mcp/list-tasks.test.ts`, `test/mcp/delete-task.test.ts`). | El borrado es lógico y no hay exportación completa (`docs/privacidad/politica-retencion.md`). Riesgo residual; se revisa con los derechos de las personas en la Parte 10. |
| 8.3.3 | Información clara sobre el uso de los datos personales y consentimiento | Parcial | Registro de tratamientos y clasificación en borrador (`docs/privacidad/registro-tratamientos.md`, `docs/privacidad/clasificacion-datos.md`). El widget recuerda «No incluyas datos personales de otras personas.» (`views/lista-tareas/new-task-form.tsx`). | No hay aviso de privacidad para las personas usuarias. Las bases jurídicas están «a validar». Riesgo residual hasta la Parte 10 (sin datos reales hasta entonces). |
| 8.3.4 | Datos sensibles identificados y con política de tratamiento | Parcial | `docs/privacidad/clasificacion-datos.md` y `docs/privacidad/politica-retencion.md`. | Son borradores que se aprueban en la Parte 10, antes de usar datos reales. Riesgo residual. |

## V9. Comunicaciones

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 9.1.1 | TLS en todas las conexiones de clientes, sin bajar a texto en claro | Cumple | Caddy es la única entrada, con HTTPS en `https://localhost` y el HTTP redirigido (`deploy/Caddyfile`). Solo Caddy publica puertos (`test/deploy/produccion-local.test.ts`). En producción `MCP_URL` tiene que ser https (`test/config/production-config.test.ts`). HSTS de un año (A4, `0e1985e`; `test/deploy/borde.test.ts`, «Caddy envía HSTS de un año, sin includeSubDomains ni preload (localhost)»). | La redirección de HTTP a HTTPS es la de Caddy por defecto. Chrome y Firefox ignoran el HSTS de `localhost`: protege de verdad cuando haya un nombre público (`docs/configuracion.md`, «HSTS en localhost»). Entre Caddy, la aplicación y Keycloak se usa HTTP dentro de la red interna, sin salida. |
| 9.1.2 | Solo suites de cifrado fuertes, comprobadas con herramientas actuales | Parcial | Configuradas de forma explícita (A4): en TLS 1.2, solo las seis suites ECDHE con AES-GCM o ChaCha20-Poly1305; las de TLS 1.3 no son configurables (`deploy/Caddyfile`; `test/deploy/borde.test.ts`, «en TLS 1.2, solo suites ECDHE con cifrado autenticado (GCM o ChaCha20)»). | No se han comprobado con una herramienta de análisis de TLS (haría falta una herramienta nueva, con permiso). Riesgo residual. |
| 9.1.3 | Solo TLS 1.2 y 1.3, con preferencia por la más reciente | Cumple | `protocols tls1.2 tls1.3` en `deploy/Caddyfile` (A4; `test/deploy/borde.test.ts`, «solo TLS 1.2 y 1.3»). | Sin comprobación con una herramienta de TLS (ver 9.1.2). |

## V10. Código malicioso

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 10.3.1 | Actualizaciones automáticas por canal seguro y firmadas | No aplica | La aplicación no tiene actualización automática. | — |
| 10.3.2 | Protección de integridad; no cargar código de fuentes no fiables | Cumple | Imágenes fijadas por digest (`test/deploy/docker-image.test.ts`, `test/deploy/produccion-local.test.ts`), `npm ci` con el fichero de bloqueo, acciones de la CI fijadas por commit (`.github/workflows/ci.yml`) y widget sin recursos externos (`test/views/views-self-contained.test.ts`). | — |
| 10.3.3 | Protección contra la toma de subdominios | No aplica | No hay DNS público: la producción local es `localhost`. | Se revisa cuando haya URL pública (Z1). |

## V11. Lógica de negocio

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 11.1.1 | Los flujos se procesan en orden y sin saltar pasos | Cumple | El borrado exige primero un permiso emitido para esa tarea, esa persona y esa sesión (`test/mcp/delete-task.test.ts`; `test/security/delete-permits.test.ts`). | — |
| 11.1.2 | Los flujos se procesan a velocidad humana realista | Cumple | Cupos por persona (60 peticiones y 20 escrituras por minuto; `test/http/rate-limit.test.ts`). La prueba de carga los comprobó contra el entorno de pruebas y recomienda mantenerlos (`docs/seguridad/carga-parte-09.md`, secciones 4 y 5; A3, `572fe80`). | No hay tiempo mínimo entre pasos; los cupos por persona ya limitan el ritmo a velocidad humana. |
| 11.1.3 | Límites por usuario en acciones de negocio | Cumple | 20 escrituras por minuto y 200 al día por persona (`test/http/rate-limit.test.ts`, «límite de escrituras por persona»). | — |
| 11.1.4 | Controles contra la automatización (exfiltración masiva, denegación de servicio) | Parcial | Cupo común de 120 por minuto y cupo por persona de 60 (`test/http/rate-limit.test.ts`), comprobados con la prueba de carga (`docs/seguridad/carga-parte-09.md`, sección 4); tope de 100 tareas por respuesta (`test/mcp/list-tasks.test.ts`, C1c). En el borde (A4): cuerpo, cabeceras y tiempos limitados, y memoria y procesos por contenedor (`test/deploy/borde.test.ts`, «A4.4: límites de cliente en el borde y de recursos por contenedor»). | Las peticiones sin token o con un token inválido reciben 401 sin gastar el cupo común, y ni la aplicación ni Caddy limitan su número: solo las frenan los límites de tamaño y de tiempo del borde (`test/http/rate-limit-sin-token.test.ts`; comentario de `src/http/rate-limit.ts`). Riesgo residual (C3). |
| 11.1.5 | Límites de negocio frente a los riesgos del modelo de amenazas | Cumple | Amenazas en `docs/amenazas.md`. Límite de 500 tareas por persona, también con altas simultáneas (`test/persistence/task-limit-concurrency.integration.test.ts`). | — |

## V12. Ficheros y recursos

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 12.1.1 | No aceptar ficheros grandes que llenen el disco o causen denegación de servicio | Cumple | Cuerpo máximo de 64 KB con 413 en la aplicación (`test/http/body-limit.test.ts`). Caddy corta por encima de 128 KiB, antes de que mcp-use lea el cuerpo completo en memoria (A4; `test/deploy/borde.test.ts`, «cuerpo de 128 KiB como máximo: por encima del límite de la aplicación y por debajo de los 4 MB de mcp-use»), y cada contenedor tiene límite de memoria y de procesos (misma prueba, A4.4). | — |
| 12.3.1 | Los nombres de fichero del usuario no se usan directamente en el sistema de ficheros | No aplica | No hay subida de ficheros ni nombres de fichero en las entradas. | — |
| 12.3.2 | Nombres de fichero validados contra LFI | No aplica | Igual que 12.3.1. | — |
| 12.3.3 | Nombres de fichero validados contra RFI y SSRF | No aplica | Igual que 12.3.1. | — |
| 12.3.4 | Protección contra descarga de ficheros reflejada (RFD) | No aplica | No hay descargas ni JSONP. Las respuestas JSON llevan `Content-Disposition: attachment; filename="api.json"` (`test/http/deploy-headers.test.ts`). | — |
| 12.3.5 | Metadatos de ficheros no usados con APIs del sistema | No aplica | Igual que 12.3.1. | — |
| 12.4.1 | Ficheros de fuentes no fiables fuera de la raíz web y con permisos limitados | No aplica | No se reciben ficheros. | — |
| 12.4.2 | Antivirus sobre ficheros de fuentes no fiables | No aplica | No se reciben ficheros. | — |
| 12.5.1 | La capa web solo sirve ciertas extensiones (sin copias, temporales ni código fuente) | Cumple | Caddy no sirve ficheros, solo reenvía. La imagen no lleva `.env`, `test`, `.git` ni `.devcontainer` (`test/deploy/docker-image.test.ts`, «.dockerignore»). | — |
| 12.5.2 | Los ficheros subidos nunca se ejecutan como HTML o JavaScript | No aplica | No hay subidas. | — |
| 12.6.1 | Lista de destinos a los que el servidor puede hacer peticiones | Cumple | La aplicación, la base y Keycloak solo están en una red interna sin salida (`test/deploy/produccion-local.test.ts`, «la aplicación, la base y Keycloak solo están en la red interna»). | — |

## V13. API y servicios web

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 13.1.1 | Mismos codificadores y analizadores en todos los componentes | Cumple | Prueba manual de la Parte 8 (`odd/tasks/parte-08-despliegue.md`): 17 variantes de ruta para llegar a la consola de administración o al realm master dan 403 en Caddy. | La prueba automática solo fija el orden del bloqueo en el Caddyfile, no las variantes. |
| 13.1.3 | Las URL de la API no exponen datos sensibles | Cumple | Una sola ruta (`/mcp`), sin claves ni tokens en la URL (ver 3.1.1). | — |
| 13.2.1 | Los métodos HTTP habilitados son válidos para el usuario y la acción | Cumple | Todas las acciones van por POST y cada herramienta exige su scope (`test/auth/tool-scopes.test.ts`). GET y DELETE reciben 204 vacío sin ejecutar herramientas (`test/characterization/mcp-use/h5-stateless-transport.test.ts`). | — |
| 13.2.2 | Validación con esquema JSON antes de aceptar la entrada | Cumple | `src/mcp/contracts.ts` con Zod, también para la salida (`test/mcp/contracts.test.ts`, «listar_tareas: salida»). | — |
| 13.2.3 | Protección anti-CSRF en servicios que usan cookies | No aplica | La API no usa cookies (token Bearer). Aun así se valida `Origin` (ver 4.2.2). | — |
| 13.3.1 | Validación con esquema XSD | No aplica | No hay XML. | — |

## V14. Configuración

| ID | Requisito (paráfrasis) | Estado | Evidencia | Qué falta / justificación |
|---|---|---|---|---|
| 14.2.1 | Componentes al día, comprobados en la construcción | Cumple | La CI bloquea los avisos altos y críticos de npm (`src/security/audit-gate-cli.ts`, `docs/seguridad/excepciones-auditoria.md`) y analiza la imagen con Trivy (`test/deploy/trivy-ci.test.ts`). Versiones exactas (`test/project-config.test.ts`). | B2 (`9c6ce68`) añade Dependabot semanal y la caché de Trivy (`.github/dependabot.yml`, `docs/mantenimiento.md`; `test/ci/mantenimiento.test.ts`). Pendiente: la primera ejecución real de la CI con la caché (L11 de la Parte 9). La imagen de Caddy no la analiza la CI y tiene dos CVE de denegación de servicio sin versión corregida (CVE-2026-116587 en go-jose y CVE-2026-78661 en x/net/html), en código que esta configuración no usa: riesgo residual para C3. |
| 14.2.2 | Sin funciones, documentación, ejemplos ni configuraciones innecesarias | Cumple | El arranque de producción no monta el Inspector (`test/http/inspector-production.test.ts`); Keycloak arranca en modo producción, sin `start-dev` (`test/deploy/produccion-local.test.ts`, «Keycloak arranca en modo producción detrás del proxy, en /auth»). | — |
| 14.2.3 | SRI para recursos alojados fuera | No aplica | El widget no carga recursos externos (`test/views/views-self-contained.test.ts`; CSP sin dominios externos). | — |
| 14.3.2 | Modos de depuración desactivados en producción | Cumple | `/mcp/inspector` da 404 en producción (`test/http/inspector-production.test.ts`). El servidor no arranca con `MCP_USE_OAUTH_DEBUG` (`test/config/auth-config.test.ts`). | — |
| 14.3.3 | Las respuestas no revelan versiones de componentes | Cumple | Sin cabeceras `Server` ni `X-Powered-By` en la aplicación (`test/http/cors-cache.test.ts`, «ninguna cabecera revela el software ni su versión»). | En el borde, el triaje de ZAP no incluye ningún aviso de versión (zap-parte-09, sección 4). |
| 14.4.1 | `Content-Type` en cada respuesta, con juego de caracteres seguro | Parcial | Las respuestas propias son JSON (`application/json`) o `text/event-stream` (`test/http/deploy-headers.test.ts`). | Las respuestas que mcp-use genera antes de los middlewares no se han revisado una a una. Lo mitiga `nosniff` en todo el borde (ver 14.4.4). Riesgo residual. |
| 14.4.2 | Las respuestas de la API llevan `Content-Disposition: attachment` | Parcial | Las respuestas JSON propias lo llevan (`test/http/deploy-headers.test.ts`). | El streaming y las respuestas previas de mcp-use (401, metadatos) no, y A4 decidió no ponerla en el borde: las consumen clientes OAuth, no navegadores, y con `nosniff` y la CSP del borde el navegador no puede ejecutarlas como página (`docs/configuracion.md`, «Cabeceras que pone Caddy»). Riesgo residual. |
| 14.4.3 | Cabecera Content-Security-Policy | Cumple | `default-src 'none'; frame-ancestors 'none'` en las respuestas propias (`src/http/cache-headers.ts`; `test/http/deploy-headers.test.ts`); CSP del widget en producción sin `'unsafe-eval'`. Caddy añade la misma CSP a las respuestas previas de mcp-use que no la traen (A4; `test/deploy/borde.test.ts`, «CSP por defecto, la misma de la aplicación, en sus respuestas que no la traen (las previas de mcp-use)»). | Keycloak mantiene su propia CSP, con `unsafe-inline`, justificada en zap-parte-09, sección 4. |
| 14.4.4 | `X-Content-Type-Options: nosniff` en todas las respuestas | Cumple | En las respuestas propias (`test/http/cors-cache.test.ts`, «cabeceras de seguridad») y, desde A4, en todas las respuestas del borde, incluidos los metadatos OAuth que marcaba ZAP (10021) (`test/deploy/borde.test.ts`, «nosniff y Referrer-Policy en todas las respuestas, con los mismos valores que la aplicación»). | — |
| 14.4.5 | Strict-Transport-Security en todas las respuestas | Cumple | `Strict-Transport-Security: max-age=31536000` en todo `https://localhost`, sustituyendo el de Keycloak (A4; `test/deploy/borde.test.ts`, «Caddy envía HSTS de un año, sin includeSubDomains ni preload (localhost)» y «las cabeceras comunes se aplican al final, sustituyendo las de Keycloak (que manda includeSubDomains)»). | Sin `includeSubDomains` ni `preload` mientras el servidor sea `localhost`; se revisan con un nombre público (`docs/configuracion.md`, «HSTS en localhost»). |
| 14.4.6 | Referrer-Policy adecuada | Cumple | `Referrer-Policy: no-referrer` en las respuestas propias (`test/http/cors-cache.test.ts`) y, desde A4, en todas las del borde, también las previas de mcp-use y las de Keycloak (misma prueba de `test/deploy/borde.test.ts` que 14.4.4). | — |
| 14.4.7 | Contenido no incrustable por terceros salvo permiso | Cumple | El servidor no sirve páginas HTML y sus respuestas llevan `frame-ancestors 'none'` (`test/http/deploy-headers.test.ts`). | — |
| 14.5.1 | Solo los métodos HTTP en uso; registrar o avisar de los demás | Parcial | En `/mcp`, GET y DELETE reciben 204 vacío sin ejecutar herramientas (`test/characterization/mcp-use/h5-stateless-transport.test.ts`); PUT y PATCH reciben 405 (comprobado por los verificadores de la Parte 6, `docs/seguridad/asvs-parte-06.md`). | Con otro `Host`, Caddy ya responde 421 en lugar de un 200 vacío (A4; `test/deploy/borde.test.ts`, «cualquier otro Host por HTTPS recibe 421 y no llega a Keycloak ni a la aplicación»). El registro de peticiones de mcp-use, fijado en `info` (B1), escribe una línea por petición con método, ruta y estado, pero no se ha comprobado la línea de un PUT o PATCH con 405, el vigilante no avisa de los métodos no válidos y Caddy no tiene registro de accesos, así que sus 421 no quedan registrados (`docs/monitorizacion.md`, sección 1). Riesgo residual. |
| 14.5.2 | `Origin` no se usa para autenticar ni autorizar | Cumple | `Origin` solo decide si se acepta la petición (`src/http/origin-guard.ts`); la identidad sale del token y la autorización, de la política central. | — |
| 14.5.3 | CORS con lista estricta y sin el origen «null» | Parcial | `cors.origin` es la lista de `ALLOWED_ORIGINS`, que rechaza «null» (`test/config/server-config.test.ts`; `test/http/cors-cache.test.ts`; `test/http/origin-guard.test.ts`). | Los metadatos OAuth que publica mcp-use admiten cualquier origen (ZAP 10098). Justificado: son públicos y sin datos de usuario (zap-parte-09, sección 4). Riesgo residual. |

## Resumen

**Recuento (128 requisitos de nivel 1):**

| Estado | Número |
|---|---|
| Cumple | 69 |
| Parcial | 20 |
| No cumple | 4 |
| No aplica | 35 |

Antes de A3, A4 y B1 eran 59, 28, 6 y 35. Pasan a «Cumple» 2.1.1, 2.1.2, 9.1.1, 9.1.3, 11.1.2, 12.1.1, 14.4.3, 14.4.4, 14.4.5 y 14.4.6.

**Huecos y tarea que los cierra:**

| Requisito | Estado | Tarea |
|---|---|---|
| 8.2.3 (caché del host) | Parcial | C2 y C3 |
| 9.1.2 (suites sin comprobar con una herramienta de TLS) | Parcial | Riesgo residual (una herramienta nueva necesitaría permiso) |
| 11.1.4 (peticiones sin token sin límite de número) | Parcial | Riesgo residual (C3) |
| 14.4.2 (`Content-Disposition` en respuestas previas de mcp-use), 14.5.1 (métodos no válidos sin aviso; Caddy sin registro de accesos) | Parcial | Riesgo residual |
| 2.1.7, 2.1.8 (lista de contraseñas prohibidas e indicador de fortaleza) | No cumple | Riesgo residual: decidir en C3; antes de usuarios reales (Parte 10) |
| 2.2.3, 2.5.5 (avisos de cambios de autenticación) | No cumple | Riesgo residual (Parte 10, con correo y usuarios reales) |
| 2.1.3, 2.1.4, 2.1.5, 2.1.6, 2.1.11, 2.1.12 (comportamiento de Keycloak no comprobado) | Parcial | Riesgo residual |
| 2.3.1 (contraseñas iniciales no temporales), 2.5.4 (administrador `admin`), 4.3.1 (administración sin MFA) | Parcial | Riesgo residual |
| 3.3.1 (ventana de revocación de 5 minutos) | Parcial | Riesgo residual (aceptación en C3) |
| 8.3.2, 8.3.3, 8.3.4 (derechos, información y política de datos) | Parcial | Riesgo residual hasta la Parte 10 |
| 14.4.1 (`Content-Type` de respuestas previas de mcp-use), 14.5.3 (CORS abierto en metadatos públicos) | Parcial | Riesgo residual |

**Otros riesgos residuales relacionados:**

- Las reglas de inyección del análisis activo de ZAP (SQL, código, comandos, XPath, XXE y plantillas) no llegaron a ejecutarse (`docs/seguridad/zap-parte-09.md`, sección 5). Los requisitos 5.2.5, 5.3.4 y 5.3.8 se dan por cumplidos por el código y las pruebas, no por el análisis dinámico. Queda pendiente de aceptación explícita en C3.
- La imagen de Caddy (`caddy:2.11.9-alpine`) tiene CVE-2026-116587 (go-jose) y CVE-2026-78661 (x/net/html), de denegación de servicio y sin versión corregida, en código que esta configuración no usa (Caddy no analiza JWK ni HTML). La CI no analiza esa imagen. Pendiente de aceptación en C3 (L14 de la Parte 9).
- Lo que depende de B1 y aún no se ha ejecutado: la prueba controlada de alertas, el registro de la tarea programada y el plazo de rotación de los registros (`docs/monitorizacion.md`, secciones 4.3, 5 y 6).
- La `passwordPolicy` y `post.logout.redirect.uris` del realm solo llegan a la producción local al recrear el volumen de Keycloak (L14 de la Parte 9).
