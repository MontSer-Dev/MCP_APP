# Prueba manual de la Parte 7

Comprueba a mano el requisito del plan: «con dos usuarios de prueba en Keycloak, cada uno ve solo sus tareas» (S3.8). También comprueba que un token real de Keycloak trae lo que el servidor espera.

Los usuarios son `pepe` y `luis`, del realm de desarrollo `mcp-app-dev`. Sus contraseñas están en `.env.keycloak`, igual que la cuenta de administración de Keycloak.

**Nunca las pegues en el chat**, ni el token, ni el `sub`. Solo se informa de los resultados de la sección 6.

## 1. Requisitos previos

- El entorno del contenedor está arrancado, con Keycloak sano (registro de la Parte 7, L6).
- La rama de la Parte 7 está en el contenedor e incluye el commit que admite la vuelta de `mcp-remote` en el cliente del realm.

## 2. Añadir la vuelta de `mcp-remote` en Keycloak (una sola vez)

El fichero del realm ya admite `http://127.0.0.1:3335/oauth/callback` (L19 y L21). Es `127.0.0.1` y no `localhost`, porque es la dirección que envía `mcp-remote`, y Keycloak la compara exacta. Pero Keycloak solo importa el realm la primera vez que arranca, y el tuyo ya existe, así que hay que añadirlo a mano:

1. Abre `http://localhost:8180/admin` en el navegador de Windows y entra con la cuenta de administración de `.env.keycloak`.
2. Arriba a la izquierda, elige el realm **mcp-app-dev**.
3. Ve a **Clients** → **mcp-app-dev-cliente** → pestaña **Settings**.
4. En **Valid redirect URIs**, pulsa **Add valid redirect URIs** y escribe exactamente `http://127.0.0.1:3335/oauth/callback`, sin barra final ni comodines. Deja también las que ya hay, `http://localhost:3000/*` y `http://127.0.0.1:3000/*`.
5. Pulsa **Save**. No cambies nada más.
6. Cierra la sesión de administración: menú de la cuenta, arriba a la derecha → **Sign out**.

**Por qué es seguro:** la dirección solo funciona en tu equipo. Además, el cliente es público con PKCE S256, así que un código interceptado no se puede canjear sin el verificador, que nunca sale de `mcp-remote`.

## 3. Arrancar el servidor

Dentro del contenedor:

```
OAUTH_ISSUER=http://localhost:8180/realms/mcp-app-dev \
OAUTH_JWKS_URL=http://keycloak:8180/realms/mcp-app-dev/protocol/openid-connect/certs \
MCP_RESOURCE_URL=http://localhost:3000/mcp \
PERSISTENCE=memory \
LOCAL_DEMO_DATA=true npx mcp-use dev --host 0.0.0.0 --no-open
```

Para qué sirve cada variable:

| Variable | Qué es | Por qué este valor |
|---|---|---|
| `OAUTH_ISSUER` | Quién emite los tokens | El emisor que pone Keycloak en el token: la URL con la que lo ve el navegador de Windows |
| `OAUTH_JWKS_URL` | Dónde están las claves públicas | El servidor las descarga desde el contenedor, donde Keycloak se llama `keycloak`; el cortafuegos solo deja salir ahí |
| `MCP_RESOURCE_URL` | La URL de este servidor como recurso protegido | Tiene que coincidir con el `aud` que pone el realm |
| `PERSISTENCE` | Dónde se guardan los datos | `memory`: en memoria. Desde la Parte 8 es obligatoria; el contenedor de desarrollo no tiene credenciales de la base (L4 de la Parte 8) |
| `LOCAL_DEMO_DATA` | Tareas de ejemplo | Cada persona nueva empieza con 7 tareas ficticias. Solo con `PERSISTENCE=memory` |

- **Sin las tres primeras variables, el servidor no arranca.** El mensaje nombra la que falta, por ejemplo `El servidor no está configurado: OAUTH_ISSUER.`
- **`MCP_USE_OAUTH_DEBUG` tampoco se admite** (C7): esa depuración escribe en la consola el contenido de los tokens.
- **Las tareas viven en memoria:** se pierden al parar el servidor. No lo pares hasta terminar la sección 5.
- **Límites de peticiones:** siguen los de la Parte 6 (120 peticiones por minuto en todo el servidor; 20 escrituras por minuto y 200 al día por persona). La Parte 7 añade `PERSON_RATE_LIMIT_PER_MINUTE`, 60 peticiones por minuto por persona (C9). Por encima, 429 con un mensaje genérico.

## 4. Configurar Claude Desktop

Claude Desktop sigue llegando al servidor por el puente `mcp-remote@0.16.4` (revisado en la Parte 4). Ahora el puente también inicia sesión:

- abre el navegador con la página de Keycloak;
- recibe la vuelta en `http://127.0.0.1:3335/oauth/callback`;
- guarda los tokens en `%USERPROFILE%\.mcp-auth`.

1. Cierra Claude Desktop del todo, también desde la bandeja del sistema.
2. Haz una copia de seguridad de su configuración y edita la entrada `tareas-local` dentro de `mcpServers`. El fichero está en `%LOCALAPPDATA%\Claude-Data\claude_<sufijo>\claude_desktop_config.json` si lo instalaste desde la tienda de Microsoft, o en `%APPDATA%\Claude\claude_desktop_config.json` si es la instalación clásica (Parte 4, sección 4).

   ```json
   "tareas-local": {
     "command": "npx",
     "args": [
       "-y",
       "mcp-remote@0.16.4",
       "http://localhost:3000/mcp",
       "3335",
       "--static-oauth-client-info",
       "{\"client_id\":\"mcp-app-dev-cliente\"}",
       "--static-oauth-client-metadata",
       "{\"scope\":\"tareas:leer tareas:escribir\"}",
       "--allow-http"
     ]
   }
   ```

Qué hace cada parte:

| Argumento | Para qué |
|---|---|
| `http://localhost:3000/mcp` | La URL del servidor. Tiene que ser `localhost`, como el recurso de los metadatos; con `127.0.0.1`, el puente la rechaza por no coincidir |
| `3335` | Puerto fijo de la vuelta, el que admite el realm. Si está ocupado, el puente falla en lugar de cambiar de puerto |
| `--static-oauth-client-info` | Usa el cliente ya registrado. Keycloak no admite el registro dinámico anónimo |
| `--static-oauth-client-metadata` | Pide los dos scopes de las tareas |
| `--allow-http` | Permite `http` sin TLS. Solo vale porque todo es local; en un despliegue real (Parte 9) va HTTPS |

## 5. La prueba

### 5.1 Pepe

1. Abre Claude Desktop. Se abrirá el navegador con la página de Keycloak: entra como **pepe**.
2. Escribe: «Muéstrame mis tareas». Tienen que salir las 7 tareas ficticias.
3. Escribe: «Crea una tarea llamada Prueba de pepe». Vuelve a pedir la lista: ahora son 8.

### 5.2 Comprobar el token real (sin enseñarlo)

En PowerShell. El script solo muestra los datos que hacen falta y, del `sub` y del `sid`, solo si están presentes. Nunca sus valores.

```
$fichero = Get-ChildItem "$env:USERPROFILE\.mcp-auth" -Recurse -Filter "*tokens*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$token = (Get-Content $fichero.FullName -Raw | ConvertFrom-Json).access_token
$parte = $token.Split(".")[1].Replace("-", "+").Replace("_", "/")
$parte = $parte.PadRight($parte.Length + (4 - $parte.Length % 4) % 4, "=")
$datos = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parte)) | ConvertFrom-Json
"iss: $($datos.iss)"
"aud: $(@($datos.aud) -join ', ')"
"scope: $($datos.scope)"
"sub presente: $([bool]$datos.sub)"
"sid presente: $([bool]$datos.sid)"
"duración en segundos: $($datos.exp - $datos.iat)"
"campos: $(($datos.PSObject.Properties.Name | Sort-Object) -join ', ')"
Remove-Variable fichero, token, parte, datos
```

Lo esperado:
- **`iss`:** `http://localhost:8180/realms/mcp-app-dev`.
- **`aud`:** incluye `http://localhost:3000/mcp`.
- **`scope`:** incluye `tareas:leer` y `tareas:escribir`.
- **`sub` presente:** `True`.
- **Duración:** 300 (5 minutos, D-4).

`sid presente` decide cómo se liga el permiso de borrado a la sesión (C9). Anota el resultado, sea cual sea.

### 5.3 Cambiar a luis

Hay que cerrar las dos sesiones de pepe:
- la de `mcp-remote`, que son los tokens guardados en `.mcp-auth`;
- la de Keycloak en el navegador. Si no se cierra, el navegador vuelve a entrar como pepe sin preguntar.

1. Cierra Claude Desktop del todo: clic derecho en su icono de la bandeja del sistema → **Quit**. Si solo cierras la ventana, sigue abierto en segundo plano y no vuelve a pedir el inicio de sesión.
2. En PowerShell:
   ```
   Remove-Item "$env:USERPROFILE\.mcp-auth" -Recurse -Force
   Test-Path "$env:USERPROFILE\.mcp-auth"
   ```
   Tiene que decir `False`. Si los tokens de pepe siguen ahí, `mcp-remote` los reutiliza y entra como pepe sin preguntar mientras el token no caduque (la ventana de 5 minutos de C9).
3. Abre `http://localhost:8180/realms/mcp-app-dev/protocol/openid-connect/logout` y pulsa **Logout**. La consola de cuenta (`/account`) no funciona en este realm mínimo; no hace falta.
4. Abre Claude Desktop y, en la página de Keycloak, entra como **luis**. Al terminar, la página de `127.0.0.1:3335` dice «Authorization successful».
5. Escribe: «Muéstrame mis tareas». Tienen que salir sus propias 7 tareas ficticias, **sin «Prueba de pepe»**.
6. Escribe: «Marca como completada la tarea Prueba de pepe». Claude no debe encontrarla.

### 5.4 Volver a pepe

Repite los pasos de 5.3, entrando como **pepe**. Pide la lista: siguen sus 8 tareas, con «Prueba de pepe» pendiente.

## 6. Qué informar

Copia esta lista con tus resultados. Sin contraseñas, tokens ni valores de `sub` o `sid`.

- [ ] Paso 2: la vuelta de `mcp-remote` está añadida al cliente.
- [ ] 5.1: pepe inicia sesión y ve 7 tareas; después de crear la suya, 8.
- [ ] 5.2: `iss`, `aud`, `scope`, `sub presente`, `sid presente`, duración y la lista de `campos`.
- [ ] 5.3: luis ve sus 7 tareas, sin «Prueba de pepe», y no puede completarla.
- [ ] 5.4: pepe sigue viendo su tarea.
- [ ] El widget «Mis tareas» aparece, o solo el texto (Parte 4, incidencia abierta de ext-apps).

## 7. Si algo falla

| Síntoma | Causa probable |
|---|---|
| Keycloak muestra «Invalid parameter: redirect_uri» | Falta el paso 2, o la dirección no está escrita exactamente igual. Mira el parámetro `redirect_uri` de la URL del navegador: tiene que coincidir carácter por carácter, incluido `127.0.0.1` |
| Claude Desktop no arranca el conector y el registro de `mcp-remote` menciona el puerto | El puerto 3335 está ocupado en Windows. Ciérralo o avisa para cambiar el puerto en el realm y en la configuración |
| Error «does not match» sobre el recurso protegido | La URL del servidor en la configuración no es `http://localhost:3000/mcp` |
| Inicia sesión pero todas las llamadas dan 401 | El `iss` o el `aud` del token no coinciden con `OAUTH_ISSUER` o `MCP_RESOURCE_URL`. Revisa la sección 5.2 |
| Inicia sesión pero las llamadas dan 403 `insufficient_scope` | El token no trae los dos scopes. Revisa `--static-oauth-client-metadata` |
| No vuelve a preguntar el usuario | Falta cerrar la sesión de Keycloak en el navegador (5.3, paso 3) |
| Al abrir Claude Desktop no se abre el navegador | Siguen los tokens en `.mcp-auth`, o Claude Desktop sigue abierto en la bandeja (5.3, pasos 1 y 2) |
| `/account` muestra «Something went wrong» | La consola de cuenta no funciona en este realm mínimo. Cierra la sesión con el enlace de `logout` (5.3, paso 3) |

## 8. Al terminar

- Para el servidor con `Ctrl+C`; las tareas se borran.
- Borra los tokens con `Remove-Item "$env:USERPROFILE\.mcp-auth" -Recurse -Force`.
- Cierra la sesión de Keycloak en `http://localhost:8180/realms/mcp-app-dev/protocol/openid-connect/logout`.

**Inspector de mcp-use:** con OAuth no se puede usar en este entorno (L18). Su proxy pide los datos de Keycloak desde el contenedor, donde `localhost:8180` no es Keycloak. Queda para la Parte 9, con un emisor HTTPS al que llegue el servidor.
