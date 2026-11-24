# Prueba manual de la Parte 8: producción local

Comprueba a mano la producción en el propio equipo (`deploy/`): Claude Desktop entra por `https://localhost/mcp`, a través de Caddy, con el Keycloak de producción (realm `mcp-app`) y PostgreSQL. Después se hace una copia y se demuestra que se restaura (criterio del plan: «Has restaurado una copia de seguridad con éxito»).

Los usuarios `pepe` y `luis` son sintéticos. Sus contraseñas de producción están en `C:\mcp-app-produccion\.env.produccion` (`PEPE_PASSWORD` y `LUIS_PASSWORD`). **Nunca las pegues en el chat**, ni los tokens, ni la frase de paso de las copias.

## 1. Requisitos previos

- El stack de producción en marcha (`docs/configuracion.md`, «Producción local»).
- El certificado raíz de Caddy en `C:\mcp-app-produccion\caddy-root.crt`. Sujeto: `CN=Caddy Local Authority - 2026 ECC Root`.
- Las claves de las copias generadas (`docs/configuracion.md`, «Copias de seguridad»).

## 2. Confiar en el certificado de Caddy

Lo necesitan dos programas:

- **El navegador**, que muestra la página de Keycloak. Se importa en el almacén **de tu usuario** (no hace falta ser administrador), en PowerShell:
  ```
  certutil -user -addstore Root C:\mcp-app-produccion\caddy-root.crt
  ```
  Windows pide confirmación en una ventana: compruebe que el sujeto es el de la sección 1 y acepta.
- **`mcp-remote`**, que usa Node y no mira el almacén de Windows. Se le pasa con `NODE_EXTRA_CA_CERTS` en la configuración de Claude Desktop (sección 3).

Al terminar la prueba se quita (sección 7).

## 3. Configurar Claude Desktop

1. Cierra Claude Desktop del todo (bandeja del sistema → **Quit**).
2. Borra los tokens anteriores: `Remove-Item "$env:USERPROFILE\.mcp-auth" -Recurse -Force`.
3. En `claude_desktop_config.json` (`%APPDATA%\Claude\`, o en Claude Desktop **Settings → Developer → Edit Config**), **retira** la entrada `tareas-local`, porque las dos usan el puerto 3335. El JSON no admite comentarios, y renombrar la entrada no la desactiva: corta el bloque, guárdalo en un fichero aparte para volver a ponerlo al final y, en su lugar, añade:

   ```json
   "tareas-produccion": {
     "command": "npx",
     "args": [
       "-y",
       "mcp-remote@0.16.4",
       "https://localhost/mcp",
       "3335",
       "--static-oauth-client-info",
       "{\"client_id\":\"mcp-app-cliente\"}",
       "--static-oauth-client-metadata",
       "{\"scope\":\"tareas:leer tareas:escribir\"}"
     ],
     "env": {
       "NODE_EXTRA_CA_CERTS": "C:\\mcp-app-produccion\\caddy-root.crt"
     }
   }
   ```

   Ya no lleva `--allow-http`: todo va por HTTPS.

## 4. La prueba

1. Abre Claude Desktop: se abre el navegador en `https://localhost/auth/...`. Entra como **pepe**.
2. «Muéstrame mis tareas»: **0 tareas**. En producción no hay datos de ejemplo.
3. «Crea una tarea llamada Prueba de producción de pepe» y otra «Segunda tarea de pepe». Vuelve a pedir la lista: 2.
4. Cambia a **luis**: cierra Claude Desktop del todo, borra `.mcp-auth`, abre `https://localhost/auth/realms/mcp-app/protocol/openid-connect/logout` y pulsa **Logout**. Abre Claude Desktop y entra como luis.
5. «Muéstrame mis tareas»: **0**, sin las de pepe. Crea «Tarea de luis».
6. Comprueba que la consola de administración no se ve: `https://localhost/auth/admin/` responde **403**.

## 5. Copia y restauración

En PowerShell, desde `C:\dev_spec\MCP_APP`:

1. Copia: `docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml --profile operaciones run --rm copia`. Anota la fecha que aparece en «Copia creada: mcp_app-**FECHA**.dump.gpg», por ejemplo `20261124T201354Z` (año, mes, día, `T`, hora, minuto y segundo en UTC, y `Z`).
2. Restauración (gpg pide tu frase de paso):
   ```
   docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml --profile operaciones run --rm restaurar FECHA
   ```
   Tiene que terminar con «Restauración correcta: ningún alias ni identidad reasignados.», con las tres comparaciones en «iguales».

## 6. Qué informar

Sin contraseñas, tokens ni la frase de paso:

- [ ] 2: el certificado está importado.
- [ ] 4.1–4.3: pepe entra por `https://localhost` y crea 2 tareas.
- [ ] 4.4–4.5: luis no ve las de pepe y crea la suya.
- [ ] 4.6: la consola de administración da 403.
- [ ] 5: la salida de la restauración (las comparaciones y la línea final).
- [ ] ¿Aparece el widget «Mis tareas» o solo texto? (C2: ahora va compilado en línea).

## 7. Al terminar

- Quita el certificado del almacén de tu usuario: `certutil -user -delstore Root "Caddy Local Authority - 2026 ECC Root"`.
- Lleva `C:\mcp-app-clave-copias\copias-privada.asc` fuera del equipo (por ejemplo, a una memoria USB) y bórralo del disco.
- Si no vas a seguir usándola, vuelve a poner el bloque `tareas-local` en Claude Desktop.
- Para parar el stack: `docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml down` (los volúmenes y los datos se conservan).

## 8. Si algo falla

| Síntoma | Causa probable |
|---|---|
| El navegador avisa de un certificado no válido | Falta la sección 2, o el certificado es de otro arranque del volumen de Caddy |
| `mcp-remote` falla con `self-signed certificate` o `unable to get local issuer` | Falta `NODE_EXTRA_CA_CERTS`, o la ruta no es correcta |
| «Invalid parameter: redirect_uri» | El realm de producción solo admite `http://127.0.0.1:3335/oauth/callback`: el puerto de la configuración tiene que ser 3335 |
| El puerto 3335 está ocupado | La entrada `tareas-local` sigue activa |
| La restauración dice «DISTINTOS» | Se creó o cambió algo entre la copia y la restauración: repite la copia y restaura enseguida |
