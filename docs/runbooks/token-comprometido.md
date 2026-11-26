# Runbook: token comprometido

Requisito del plan: «token comprometido (revocar en Keycloak)». Gravedad orientativa: G2; G1 si hay escrituras ajenas confirmadas o datos personales reales. Decide: el responsable del proyecto. Convenciones de los comandos (`dc`, «bloque kcadm», consultas): [README](README.md).

## Alcance

- Un **token de acceso** o un **token de refresco** de una persona expuesto (en un chat, una captura, un registro, un ticket o el equipo de otra persona). `mcp-remote` guarda los de Claude Desktop en `%USERPROFILE%\.mcp-auth`.
- Las **credenciales** de una cuenta del realm `mcp-app` (hoy, los usuarios sintéticos `pepe` y `luis`).
- Si lo expuesto es una clave de firma del realm o la contraseña del administrador de Keycloak, el procedimiento es [Secreto filtrado](secreto-filtrado.md).

## Cómo funciona hoy (lo que condiciona la respuesta)

Fuente: `docs/caducidad-y-revocacion.md`, `deploy/keycloak/realm-mcp-app.json`, `src/auth/`.

- El servidor **no guarda tokens** (D5). La identidad sale del token verificado: emisor y `subject`, que el servicio de identidad traduce al identificador interno (`identity.identities`). En el chat solo circula el alias (`TEC-0001`).
- El servidor verifica cada token **en local** (firma, emisor, `aud`, caducidad y scope), sin preguntar a Keycloak. Por eso:
  - el token de acceso vale hasta su `exp`: **como mucho 5 minutos** (`accessTokenLifespan` = 300);
  - cerrar la sesión en Keycloak impide obtener tokens nuevos con el token de refresco, pero no invalida el de acceso ya emitido;
  - la política «not before» de Keycloak **no afecta** a este servidor, porque no hace introspección;
  - la única forma de invalidar al instante todos los tokens es **rotar la clave de firma** del realm y **reiniciar la aplicación** (guarda las claves públicas hasta 10 minutos).
- Las sesiones de Keycloak caducan a los 30 minutos sin actividad y a las 10 horas en total. Mientras la sesión vive, el token de refresco permite obtener tokens nuevos: es la parte más peligrosa.
- Los permisos sobre las tareas no salen del token: un token robado solo da acceso a las tareas de **su** persona (cada usuario solo accede a lo suyo, Etapas 1 a 3).

## Síntomas y detección

- Aviso de la persona afectada o de quien vio el token.
- Un token visible en un registro, un ticket, una captura o un mensaje.
- Escrituras en la auditoría de un alias a horas o con un volumen raros:
  ```
  dc exec -T db bash -c 'PGPASSWORD=$POSTGRES_PASSWORD psql -U postgres --dbname=mcp_app' <<'SQL'
  SELECT date_trunc('hour', e.occurred_at) AS hora, e.action, e.result, count(*)
  FROM app.audit_events e JOIN app.users u ON u.tecnico_id = e.subject
  WHERE u.alias = 'TEC-0001' AND e.occurred_at > now() - interval '2 days'
  GROUP BY 1, 2, 3 ORDER BY 1;
  SQL
  ```
- Rechazos de tokens en el registro interno (evento `token_rechazado`, sin el token):
  ```
  dc logs --no-color --since 24h app | grep -c '"evento":"token_rechazado"'
  ```
- **Pendiente (B1):** alertas automáticas ante picos de fallos de autenticación. Hasta entonces, la detección es manual.
- **Pendiente (sin tarea):** el realm no guarda eventos de inicio de sesión de Keycloak, así que no hay historial de accesos por usuario en el proveedor de identidad.

## Impacto

- Lectura y escritura de las tareas de la persona afectada durante la vida del token (5 minutos) o, con el token de refresco, mientras viva la sesión (hasta 10 horas).
- No da acceso a tareas de otras personas ni a la administración de Keycloak.

## Contención

Empezar por el nivel más bajo que corte el daño. Primero, obtener el identificador de Keycloak de la persona a partir de su alias (consulta «De alias a identificador» del [README](README.md)) y guardarlo solo en la terminal: `SUB=<SUB>`.

1. **Cerrar las sesiones de la persona** (invalida el token de refresco; el de acceso sigue, como mucho, 5 minutos). Con el bloque kcadm y `-e SUB="$SUB"`:
   ```
   "$kc" create "users/$SUB/logout" --config "$cfg" -r mcp-app
   ```
   No verificado en este stack: el repositorio no usa todavía esta acción.
2. **Si la cuenta está comprometida** (credenciales, no solo un token), además desactivar el usuario:
   ```
   "$kc" update "users/$SUB" --config "$cfg" -r mcp-app -s enabled=false
   ```
   No verificado en este stack.
3. **Emergencia, todos los tokens fuera ya** (G1, o si no se sabe de quién es el token): rotar la clave de firma del realm (procedimiento en [Secreto filtrado](secreto-filtrado.md), «Clave de firma del realm») y reiniciar la aplicación:
   ```
   dc restart app
   ```
   Efecto: todas las personas tienen que volver a iniciar sesión.
4. En el equipo de la persona afectada: cerrar Claude Desktop y borrar los tokens guardados por `mcp-remote` (PowerShell):
   ```
   Remove-Item "$env:USERPROFILE\.mcp-auth" -Recurse -Force
   ```

## Erradicación

- Averiguar por dónde salió el token, sin copiarlo en el registro del incidente:
  - ¿un registro con depuración de OAuth? `MCP_USE_OAUTH_DEBUG` solo se admite ausente o vacía (`docs/configuracion.md`); comprobar que `deploy/docker-compose.yml` no la define;
  - ¿una captura, un chat o un ticket? Retirarlo de allí (ver [Filtración en informes](filtracion-en-informes.md));
  - ¿un fichero del repositorio? `gitleaks` se ejecuta en la CI sobre todo el historial; si el token llegó a un commit, seguir [Secreto filtrado](secreto-filtrado.md), «Secreto en el repositorio».
- Si se desactivó la cuenta, cambiar su contraseña de forma interactiva (procedimiento en [Secreto filtrado](secreto-filtrado.md), «Contraseñas de pepe y luis»).

## Recuperación

1. Reactivar el usuario cuando la causa esté corregida (bloque kcadm con `-e SUB="$SUB"`; no verificado en este stack):
   ```
   "$kc" update "users/$SUB" --config "$cfg" -r mcp-app -s enabled=true
   ```
2. La persona inicia sesión de nuevo desde Claude Desktop (sección 4 de `docs/ux/prueba-manual-parte-08.md`).
3. Revisar en la auditoría las escrituras del periodo expuesto (consulta de «Síntomas»). Las tareas cambiadas por un tercero se corrigen desde la propia cuenta; si hace falta volver a un estado anterior, ver [Pérdida de datos](perdida-de-datos.md).

## Verificación

- El usuario queda desactivado o sin sesiones (bloque kcadm con `-e SUB="$SUB"`; cuenta las sesiones sin mostrar sus direcciones IP):
  ```
  "$kc" get "users/$SUB" --config "$cfg" -r mcp-app --fields enabled --format csv --noquotes
  "$kc" get "users/$SUB/sessions" --config "$cfg" -r mcp-app --fields id --format csv --noquotes | grep -c . || true
  ```
- Pasados 5 minutos (o tras rotar la clave y reiniciar), el cliente con el token antiguo recibe 401 y aparece `token_rechazado` en el registro interno.
- Si se rotó la clave: `dc ps` muestra la aplicación `healthy` y una persona de prueba puede volver a entrar.

## Comunicación y registro

- Registro en el `## Log` de la parte en curso (formato en el [README](README.md)), con el alias, nunca con el `subject`.
- Avisar a la persona afectada de que tendrá que volver a iniciar sesión.
- Con datos personales reales (Etapa 4) y escrituras ajenas confirmadas: el responsable valora la notificación del artículo 33 del RGPD.

## Lecciones

- ¿Se tardó en detectar? Aportar el caso a las alertas de B1.
- ¿El token salió por un registro? Añadir una prueba que lo impida (como la prueba 7 de la Parte 7: los tokens no aparecen en los registros).

## Pendiente

- **B1:** alertas ante picos de fallos de autenticación.
- **Sin tarea asignada:** eventos de inicio de sesión de Keycloak, para tener historial de accesos.
- **Parte 10:** retirar un scope a una sola persona exige roles; hoy los scopes son del cliente (`docs/caducidad-y-revocacion.md`).

## Ensayo

No ensayado todavía.
