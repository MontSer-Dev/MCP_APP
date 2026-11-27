# Caducidad y revocación de tokens

Parte 7, C9. Responde al refuerzo V3 del plan (S7, literal): «Documentar caducidad y revocación de JWT, revalidación de roles y procedimientos para sesiones activas. Un rol eliminado del proveedor no desaparece automáticamente de un token aún válido.»

Lo comprueban las pruebas de `test/auth/revocation.test.ts` y `test/auth/oauth-provider.test.ts` (C3).

## Cómo funciona

- **Cada petición lleva su token de acceso**, y el servidor lo verifica en local, cada vez:
  - la firma, con las claves públicas de Keycloak;
  - el emisor y el destinatario (`aud`);
  - la caducidad (`exp`, `nbf`);
  - el scope de cada herramienta.
- **El servidor no guarda sesiones** ni pregunta a Keycloak por cada token: no hay introspección. Un token válido cuando llega se acepta hasta que caduca.
- **La identidad** sale del token (emisor y `sub`) y se traduce al identificador interno en cada petición.
- **Los permisos sobre las tareas no salen del token.** Los decide la función de autorización con el usuario autenticado. El token solo aporta la identidad y los scopes.

## Ventana de revocación: 5 minutos

La ventana es la vida del token de acceso: `accessTokenLifespan` = 300 segundos en el realm (decisión D-4). Una prueba la fija y falla si alguien la alarga.

Cuando algo cambia en Keycloak (se cierra una sesión, se desactiva un usuario, se quita un scope o un rol), el token ya emitido sigue siendo válido hasta su `exp`. El efecto llega, como mucho, **5 minutos después**, que es cuando el cliente necesita un token nuevo:
- si la sesión de Keycloak se cerró o el usuario está desactivado, Keycloak ya no emite tokens nuevos;
- si se quitó un scope, el token nuevo no lo trae, y las herramientas que lo exigen responden 403.

Las sesiones de Keycloak duran como mucho 30 minutos sin actividad (`ssoSessionIdleTimeout`) y 10 horas en total (`ssoSessionMaxLifespan`). Pasado ese tiempo hay que volver a iniciar sesión.

## Un rol o un scope retirado no desaparece del token vigente

Es la advertencia literal del plan, y aquí se cumple tal cual:
- **Scopes:** un token emitido con `tareas:escribir` permite escribir durante sus 5 minutos, aunque el scope se haya retirado en Keycloak después.
- **Roles:** en las Etapas 1 a 3 el servidor no usaba roles: cada persona solo accedía a lo suyo. Desde la Parte 10 el rol **sí** se lee del token (`realm_access.roles`, `roleFromClaims` en `src/auth/caller-role.ts`; ADR-005), y la función de autorización decide con él. Esto sustituye a lo que decía esta sección antes de la Parte 10, que suponía que el rol no iría en el token.
  - **Retirar un rol de Keycloak surte efecto cuando caduca el token de acceso ya emitido: como máximo 5 minutos** (`accessTokenLifespan` = 300 s). Hasta entonces, el token vigente conserva el rol retirado.
  - **Sin rol, o con dos roles de la aplicación, el servidor deniega todo.** Si al renovar el token la persona ya no tiene ningún rol conocido, o tiene más de uno, el rol es `null` y `authorize` deniega (`test/auth/role-claims.test.ts`, `test/security/permission-matrix.test.ts`).
  - **Comprobado a mano el 2026-11-26, solo en el Keycloak de desarrollo:** con el realm importado, un usuario con `administracion` entra y no puede crear tareas. **Con el token real del Keycloak de desarrollo (2026-11-27, `scripts/dev/inspeccionar-token.ts`, prueba manual del responsable con un usuario por rol): `realm_access.roles` trae el rol, la aplicación lo interpreta bien (`tecnico`, `responsable`, `administracion` y `direccion`), la firma RS256, el emisor, el destinatario y la caducidad son correctos, el token dura 300 s, trae `sid` y los scopes pedidos, y no lleva correo ni nombre (solo `aud, azp, exp, iat, iss, jti, realm_access, scope, sid, sub, typ`).** **Sigue sin comprobar:** los realms de producción local y de pruebas, el caso de una persona con dos roles en un token real, la retirada de un rol y que un scope no pedido no llegue (la prueba automática del realm solo verifica los ficheros, `test/deploy/realm-roles.test.ts`). Se comprobarán antes de usar datos reales.
  - Visión completa de qué ve cada rol: `docs/roles-y-permisos.md`.

## Escrituras sensibles

- **Sin autorización actual, ninguna escritura funciona.** Cada escritura se verifica con el token que trae en ese momento, no con el que tenía cuando empezó.
  - Con un token caducado: 401.
  - Sin `tareas:escribir`: 403.
- **El permiso de borrado tampoco sustituye a la autorización.** Es de un solo uso, caduca a los 2 minutos y está ligado a la persona y a la tarea (Parte 5). Desde la Parte 11 también protege el borrado de presupuestos, ligado además al tipo de recurso: un permiso de tarea no sirve para un presupuesto ni al revés. Si se pidió con un token válido y se confirma con uno caducado o sin el scope, el borrado falla y la tarea sigue ahí. Lo comprueban las pruebas.
- **El permiso también está ligado a la sesión de Keycloak** (`sid` del token, C9). El token real lo trae (prueba manual de C8). Un permiso pedido en una sesión no sirve desde otra sesión de la misma persona: responde igual que un permiso inventado, queda gastado y la tarea sigue ahí. La sesión sale del token verificado, nunca de los argumentos. Lo comprueba `test/auth/session-permit.test.ts`.

## Procedimientos para sesiones activas

En la consola de administración de Keycloak (`http://localhost:8180/admin`, realm `mcp-app-dev`):

| Situación | Qué hacer | Efecto en el servidor |
|---|---|---|
| Cerrar la sesión de una persona | **Users** → la persona → **Sessions** → **Sign out** | No obtiene tokens nuevos. El actual vale como mucho 5 minutos más |
| Bloquear a una persona | **Users** → la persona → desactivar **Enabled** | Igual: como mucho 5 minutos |
| Cerrar todas las sesiones | **Sessions** → **Sign out all active sessions** | Igual: como mucho 5 minutos |
| Quitar el permiso de escritura a todos | **Clients** → `mcp-app-dev-cliente` → **Client scopes**: quitar `tareas:escribir` | Los tokens nuevos no lo traen: como mucho 5 minutos. En este realm los scopes son del cliente, no de cada persona; quitárselo a una sola exige roles (Parte 10) |
| Quitar un rol a una persona (Parte 10) | **Users** → la persona → **Role mapping**: quitar el rol de realm (`tecnico`, `responsable`, `administracion` o `direccion`) | Como mucho 5 minutos: el token vigente conserva el rol hasta caducar; el siguiente no lo trae y el servidor deniega. La asignación de roles se ensayó en el Keycloak de desarrollo (2026-11-26); la retirada de un rol, todavía no |
| Emergencia: invalidar todos los tokens ya | **Realm settings** → **Keys**: crear una clave nueva y desactivar la antigua; después, **reiniciar el servidor MCP** | Inmediato tras el reinicio. Sin reiniciar, el servidor guarda las claves públicas hasta 10 minutos (caché de jose que usa mcp-use) |

Ninguno de estos pasos pide ni muestra contraseñas o tokens.

## Pendiente fuera de esta parte

- **MFA o autenticación reforzada para funciones administrativas** (S6): llegan con los roles de la Etapa 4.
- **Mensajes genéricos en los 401 y 403** (resuelto en la Parte 8, A5): todo token que rechaza nuestro verificador responde `invalid_token` con el texto fijo «Invalid access token», y el motivo concreto queda en el registro interno. Residuo: los pasos que mcp-use hace después del verificador (por ejemplo, un `sub` vacío) responden con sus propios textos fijos, sin datos del token.
- **Emisor HTTPS y ventana revisada para producción**: Parte 9.

## Nota de la Parte 12 (2026-11-26)

- **Las escrituras de sesiones siguen la misma regla.** `iniciar_tarea`, `parar_tarea`, `corregir_sesion` y `anular_sesion` exigen el scope `tareas:escribir` y el rol que trae el token en ese momento, como el resto de escrituras. Quitar el rol de técnico o el scope en Keycloak deja de permitirlas como mucho a los 5 minutos de la ventana.
- **Dentro de esa ventana** un técnico al que se le acaba de quitar el rol puede, todavía, iniciar o parar sus cronómetros (las escrituras de sesiones están limitadas por persona y quedan auditadas, pero no se cortan antes).
- **No comprobado:** no hay una prueba de revocación específica para las herramientas de sesiones; `test/auth/revocation.test.ts` solo se modificó para cebar las dos vistas nuevas.
