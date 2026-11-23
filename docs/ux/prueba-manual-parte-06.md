# Prueba manual de la Parte 6

> **Histórica.** Desde la Parte 7 el servidor exige un token de Keycloak, y `LOCAL_OWNER_ID` ya no existe: la identidad sale del token. Estos pasos ya no funcionan tal cual. La prueba manual vigente, con los usuarios de prueba pepe y luis, es la de la Parte 7.

Comprueba a mano dos cosas:
- que el servidor endurecido sigue funcionando en Claude Desktop;
- que sus controles responden como dicen las pruebas automáticas.

Solo datos ficticios.

## 1. Arrancar el servidor

Igual que en la Parte 4 (`docs/ux/prueba-manual-parte-04.md`, sección 1), dentro del contenedor:

```
LOCAL_OWNER_ID=0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee LOCAL_DEMO_DATA=true npx mcp-use dev --host 0.0.0.0 --no-open
```

- **`--host 0.0.0.0`:** hace falta para que Windows llegue al servidor del contenedor. Sin esa opción escucha solo en `127.0.0.1`, dentro del contenedor (C2).
- **Validación del Host:** aunque escuche en todas las interfaces, el servidor sigue comprobando la cabecera Host. Solo acepta `localhost` y `127.0.0.1` (C4, `ALLOWED_HOSTS`).
- **Configuración inválida:** si una variable de la configuración no es válida, el servidor no arranca. El mensaje nombra la variable: `El servidor no está configurado: PORT.` (C1).

Variables de la Parte 6, todas opcionales. Su validación está en `src/config/server-config.ts`.

| Variable | Por defecto | Qué controla |
|---|---|---|
| `HOST` | `127.0.0.1` | Interfaz de escucha (solo IPv4) |
| `PORT` | `3000` | Puerto |
| `ALLOWED_ORIGINS` | `http://localhost:<PORT>,http://127.0.0.1:<PORT>` | Orígenes exactos permitidos (Origin y CORS) |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Nombres de host permitidos en la cabecera Host |
| `MAX_BODY_BYTES` | `65536` | Tamaño máximo del cuerpo (entre 1024 y 1048576) |
| `RATE_LIMIT_PER_MINUTE` | `120` | Peticiones por minuto en todo el servidor (sin contar GET ni HEAD) |
| `WRITE_LIMIT_PER_MINUTE` | `20` | Escrituras por minuto por persona |
| `WRITE_LIMIT_PER_DAY` | `200` | Escrituras al día por persona |

## 2. Controles desde Windows (PowerShell)

El cuerpo de la petición va en un fichero. Windows PowerShell 5.1 quita las comillas dobles de un texto al pasárselo a `curl.exe`, y con `-d $cuerpo` el servidor recibe un JSON roto: responde `400 Invalid JSON` a todo, antes de revisar el Origin.

```
$cuerpo = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"prueba","version":"0"}}}'
$fichero = Join-Path $env:TEMP "cuerpo-prueba-p6.json"
[IO.File]::WriteAllText($fichero, $cuerpo)
$cabeceras = @("-H", "Content-Type: application/json", "-H", "Accept: application/json, text/event-stream")
curl.exe -s -o NUL -w "sin Origin: %{http_code}`n" @cabeceras --data-binary "@$fichero" http://127.0.0.1:3000/mcp
curl.exe -s -o NUL -w "Origin ajeno: %{http_code}`n" @cabeceras -H "Origin: https://evil.example" --data-binary "@$fichero" http://127.0.0.1:3000/mcp
curl.exe -s -o NUL -w "localhost en otro puerto: %{http_code}`n" @cabeceras -H "Origin: http://localhost:4000" --data-binary "@$fichero" http://127.0.0.1:3000/mcp
curl.exe -s -o NUL -w "Host ajeno: %{http_code}`n" @cabeceras -H "Host: evil.example" --data-binary "@$fichero" http://127.0.0.1:3000/mcp
curl.exe -s -D - -o NUL @cabeceras --data-binary "@$fichero" http://127.0.0.1:3000/mcp | Select-String "cache-control|nosniff|referrer"
Remove-Item $fichero
```

Qué debería pasar:

| Caso | Esperado | Control |
|---|---|---|
| Sin Origin | 200 | Las llamadas entre servidores, como `mcp-remote`, se aceptan (C3) |
| Origin ajeno | 403 | DNS rebinding y peticiones desde una web ajena (C3) |
| `localhost` en otro puerto | 403 | El hueco de mcp-use que cierra el middleware propio (H1, C3) |
| Host ajeno | 403 | DNS rebinding (C4) |
| Cabeceras | `no-store`, `nosniff`, `no-referrer` | Caché (C5) y lista ASVS (C11) |

## 3. Claude Desktop sigue funcionando

1. Cierra Claude Desktop del todo, también desde la bandeja del sistema, y vuelve a abrirlo.
2. En **Configuración → Desarrollador**, `tareas-local` debe aparecer como conectado. `mcp-remote` no envía Origin y su Host es `127.0.0.1:3000`, que está permitido.
3. En un chat normal (no en modo agente), pide «¿Qué tareas tengo?». Debe mostrarse el widget con las 7 tareas.
4. Crea una tarea desde el widget y completa otra. Las dos cosas deben funcionar igual que en la Parte 5.

Si Claude Desktop no conecta, revisa que el servidor esté arrancado con `--host 0.0.0.0` y que no hayas cambiado `ALLOWED_HOSTS`.

## 4. Qué no se ve a mano

- **Auditoría (C9):** en esta etapa vive en memoria y se pierde al reiniciar. La versión en PostgreSQL está probada contra la base de pruebas y se conecta en la Parte 8.
- **Límites (C6 y C7):** 64 KB por petición, 120 peticiones por minuto en todo el servidor, y 20 escrituras por minuto y 200 al día por persona. Los cubren las pruebas automáticas, porque a mano harían falta decenas de peticiones seguidas.
