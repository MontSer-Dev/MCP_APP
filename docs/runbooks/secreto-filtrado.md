# Runbook: secreto filtrado

Requisito del plan: «secreto filtrado (rotar)». Gravedad orientativa: G2; G1 si el secreto da acceso a datos o si hay indicios de uso. Decide: el responsable del proyecto. Convenciones de los comandos (`dc`, `$E`, «bloque kcadm»): [README](README.md).

Regla principal: **un secreto expuesto se rota siempre**, aunque se haya borrado de donde apareció. Borrarlo no deshace la exposición.

## Alcance e inventario

Secretos de la producción local. Los del fichero de secretos los genera `scripts/deploy/generar-env-produccion.sh` en `C:\mcp-app-produccion\.env.produccion`, fuera del repositorio.

| Secreto | Dónde se usa | Cuándo lo lee el servicio | Cómo se rota | Qué se reinicia |
|---|---|---|---|---|
| `POSTGRES_PASSWORD` | Superusuario `postgres`; servicios `copia` y `restaurar` | `initdb`, solo al crear el volumen | `\password postgres` + fichero | `db` (se recrea con `up -d`); `copia` y `restaurar` lo leen en cada ejecución |
| `APP_DB_PASSWORD` | Rol `app_user` | `01-roles.sh`, solo al crear el volumen | `\password app_user` + fichero | `app` |
| `IDENTITY_DB_PASSWORD` | Rol `identity_user` | Ídem | `\password identity_user` + fichero | `app` y `migrate` |
| `MIGRATOR_DB_PASSWORD` | Rol `migrator_user` | Ídem | `\password migrator_user` + fichero | `migrate` |
| `KEYCLOAK_DB_PASSWORD` | Rol `keycloak_user` | Ídem | `\password keycloak_user` + fichero | `keycloak` |
| `KC_BOOTSTRAP_ADMIN_PASSWORD` | Administrador `admin` del realm `master` | Solo en el primer arranque, si no existe ningún administrador | `kcadm.sh set-password` + fichero | `keycloak` (para que su entorno coincida) |
| `PEPE_PASSWORD`, `LUIS_PASSWORD` | Usuarios sintéticos del realm `mcp-app` | Solo al importar el realm la primera vez (`--import-realm` no reimporta un realm existente) | `kcadm.sh set-password` + fichero | Nada |
| Clave de firma del realm | Firma los tokens (RS256) | Keycloak la guarda en su base | Clave nueva y desactivar la antigua | `app` (caché de claves públicas, hasta 10 minutos) |
| Clave privada de las copias y su frase de paso | Descifrar las copias (`deploy/copias/`) | Solo al restaurar | Par de claves nuevo | Nada; copias nuevas |
| Autoridad de certificación local de Caddy | Certificado de `https://localhost` | Volumen `caddy-data` | Volumen nuevo | `caddy` y los clientes que confían en ella |

Fuera de la producción local:

- **Desarrollo:** `.env` y `.env.keycloak` del repositorio, ignorados por Git; solo valores de desarrollo. Se regeneran sin afectar a la producción local (`docs/configuracion.md`, «Separación de entornos»).
- **CI:** no guarda secretos. El token de GitHub del trabajo es de solo lectura (`permissions: contents: read`) y `actions/checkout` no lo conserva (`persist-credentials: false`). La contraseña de PostgreSQL de la CI es desechable por ejecución.
- **Cuenta de GitHub y otros servicios del responsable:** se rotan desde la web de cada servicio; el asistente nunca los ve.

Importante: **cambiar el valor en el fichero de secretos no rota nada** para los secretos que se leen solo al inicializar (columna «Cuándo lo lee»). Hay que cambiarlo en el servicio y después en el fichero, para que los dos coincidan.

## Síntomas y detección

- Un secreto visible en un commit, un registro, una captura, un ticket, un chat o la memoria persistente.
- Fallo de `gitleaks` (CI, historial completo) o de la regla `p/secrets` de Semgrep.
- Accesos que no cuadran: conexiones a la base o inicios de sesión en Keycloak que nadie reconoce.
- **Pendiente (B1):** alertas de fallos de autenticación.

## Impacto

Depende del secreto: los roles de la base dan acceso a sus esquemas (el de identidad, a las correspondencias; `postgres`, a todo); el administrador de Keycloak, a todas las cuentas; la clave de firma permite fabricar tokens válidos para cualquier persona; la clave privada de las copias con su frase de paso, leer todas las copias. Hoy solo se alcanzan desde el propio equipo: Caddy publica solo en `127.0.0.1` y el resto vive en una red interna sin salida.

## Contención

1. Si hay indicios de uso: parar la entrada (`dc stop caddy`) mientras se rota.
2. Retirar el secreto de donde apareció, sin copiarlo en el registro del incidente (ver [Filtración en informes](filtracion-en-informes.md)).
3. Rotar con el procedimiento de su fila (abajo).

## Erradicación: rotación por secreto

Antes de empezar: generar el valor nuevo en un gestor de contraseñas (por ejemplo, 48 caracteres hexadecimales, como el generador) y tenerlo a mano para pegarlo. No se escribe en ningún comando.

### Roles de PostgreSQL (`POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `IDENTITY_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD`, `KEYCLOAK_DB_PASSWORD`)

En PowerShell, desde la raíz del repositorio:

1. Parar quien use el rol, para que nadie conecte con la contraseña antigua a medias:
   ```
   docker compose @E stop caddy app keycloak
   ```
2. Entrar en psql como `postgres` (con la contraseña que el contenedor ya tiene):
   ```
   docker compose @E exec db bash -c 'PGPASSWORD=$POSTGRES_PASSWORD psql -U postgres --dbname=postgres'
   ```
3. Cambiar la contraseña con la petición interactiva de psql (no se muestra ni queda en el historial; psql la envía cifrada). Los nombres de rol son los que fija el generador:
   ```
   \password app_user
   \q
   ```
   Para el superusuario, `\password postgres`.
4. Editar en el fichero de secretos la línea correspondiente con el valor nuevo (con un editor, sin compartir pantalla).
5. Volver a levantar el stack. Compose recrea los servicios cuyo entorno cambió, y `migrate` vuelve a ejecutarse antes que la aplicación:
   ```
   docker compose @E up -d
   ```
6. Si se rotó `POSTGRES_PASSWORD`, hacer una copia para comprobar que los servicios de operaciones la usan: `docker compose @E --profile operaciones run --rm copia`.

### Contraseña del administrador de Keycloak (`KC_BOOTSTRAP_ADMIN_PASSWORD`)

En PowerShell, con terminal interactiva dentro del contenedor:

```
docker compose @E exec keycloak bash
```

Dentro:

```
kc=/opt/keycloak/bin/kcadm.sh; cfg=/tmp/kcadm.config
"$kc" config credentials --config "$cfg" --server http://localhost:8080/auth --realm master --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null 2>&1
"$kc" set-password --help
"$kc" set-password --config "$cfg" -r master --username "$KC_BOOTSTRAP_ADMIN_USERNAME"
rm -f "$cfg"; exit
```

- **No verificado en este stack:** que `set-password` sin `--new-password` pida la contraseña de forma interactiva. Por eso el bloque muestra antes la ayuda de la versión instalada. Si no la pide, **no** se pasa con `--new-password` en la línea de comandos: se deja anotado como pendiente y se decide con el responsable.
- Después, editar `KC_BOOTSTRAP_ADMIN_PASSWORD` en el fichero de secretos y recrear Keycloak para que su entorno tenga el valor nuevo (lo usa el «bloque kcadm»): `docker compose @E up -d keycloak`. Según la documentación de Keycloak, las variables de arranque solo crean el administrador si no existe ninguno, así que no lo vuelven a crear.

### Contraseñas de pepe y luis

Igual que el administrador, con `-r mcp-app --username pepe` (o `luis`) en `set-password`; mismas advertencias. Actualizar `PEPE_PASSWORD` o `LUIS_PASSWORD` en el fichero para que coincida (solo se usa si el realm se vuelve a importar desde cero). No hace falta reiniciar nada. Si se sospecha uso, cerrar antes sus sesiones ([Token comprometido](token-comprometido.md)).

### Clave de firma del realm

Invalida al instante todos los tokens, de todas las personas. Con el bloque kcadm. **No verificado en este stack**: los comandos siguen la documentación oficial de la CLI de administración de Keycloak (creación de un proveedor de claves `rsa-generated`), no se usan todavía en el repositorio y se ensayan primero en el entorno de pruebas.

1. Ver las claves y los proveedores actuales:
   ```
   "$kc" get keys --config "$cfg" -r mcp-app
   "$kc" get components --config "$cfg" -r mcp-app -q type=org.keycloak.keys.KeyProvider --fields id,name,providerId --format csv --noquotes
   ```
2. Crear una clave nueva con más prioridad que la actual:
   ```
   realm_id=$("$kc" get realms/mcp-app --config "$cfg" --fields id --format csv --noquotes)
   "$kc" create components --config "$cfg" -r mcp-app -s name=rsa-rotada -s providerId=rsa-generated \
     -s providerType=org.keycloak.keys.KeyProvider -s parentId="$realm_id" \
     -s 'config.priority=["200"]' -s 'config.enabled=["true"]' -s 'config.active=["true"]' -s 'config.keySize=["2048"]'
   ```
3. **Desactivar** (no solo dejar pasiva) la clave antigua: una clave pasiva sigue sirviendo para verificar tokens, y esta aplicación los aceptaría. Con `-e ID_ANTIGUA=<ID>` (identificador del proveedor antiguo del paso 1):
   ```
   "$kc" update "components/$ID_ANTIGUA" --config "$cfg" -r mcp-app -s 'config.enabled=["false"]'
   ```
4. Reiniciar la aplicación (guarda las claves públicas hasta 10 minutos): `dc restart app`.

### Clave privada de las copias o su frase de paso

1. Conservar la clave privada antigua **fuera del equipo**: sin ella, las copias anteriores no se pueden restaurar.
2. `generar-claves.sh` se niega a sobrescribir. Mover a otra carpeta (fuera del repositorio) `C:\mcp-app-produccion\claves\copias-publica.asc` y, si sigue en el equipo, `C:\mcp-app-clave-copias\copias-privada.asc`.
3. Generar el par nuevo (sin red; gpg pide la frase de paso nueva): `docker compose @E --profile operaciones run --rm claves`.
4. Hacer una copia y ensayar su restauración (ver [Pérdida de datos](perdida-de-datos.md), «Comprobar la copia»).
5. Si se expusieron **a la vez** la clave privada, la frase de paso y las copias, los datos de esas copias se consideran expuestos: el responsable decide si destruir las copias antiguas (se pierden puntos de restauración) y si aplica [Filtración en informes](filtracion-en-informes.md).

### Autoridad de certificación local de Caddy

1. Quitar el contenedor y borrar su volumen (acción destructiva; la decide el responsable):
   ```
   dc rm -s -f caddy
   docker volume rm mcp-app-produccion_caddy-data
   dc up -d caddy
   ```
2. Exportar el certificado raíz nuevo y sustituir la confianza en el equipo (pasos 3 de «Producción local» de `docs/configuracion.md` y 2 y 7 de `docs/ux/prueba-manual-parte-08.md`): `certutil -user -delstore Root "Caddy Local Authority - 2026 ECC Root"`, después `certutil -user -addstore Root C:\mcp-app-produccion\caddy-root.crt`, comprobando el sujeto. `NODE_EXTRA_CA_CERTS` de Claude Desktop apunta al mismo fichero.

### Secreto en el repositorio

1. Rotar primero (procedimientos anteriores): el secreto ya está expuesto.
2. Retirarlo del árbol con un commit normal.
3. Reescribir el historial y forzar el push es destructivo y afecta a las PR abiertas: solo lo decide y lo hace el responsable, desde Windows.
4. `gitleaks` en la CI comprueba todo el historial: hasta que se reescriba, seguirá fallando, y eso es correcto.

## Recuperación

- `dc ps`: todos los servicios `healthy` (o `migrate` terminado con 0: `dc ps -a migrate`).
- Una persona de prueba inicia sesión y lista sus tareas (sección 4 de `docs/ux/prueba-manual-parte-08.md`).

## Verificación

- Roles de la base: la aplicación y `migrate` arrancan con los valores nuevos; con el antiguo, la conexión se rechaza (`scram-sha-256` en todas las reglas, Parte 8, L23).
- Administrador de Keycloak: el «bloque kcadm» funciona con el valor nuevo del fichero.
- Clave de firma: un token emitido antes de la rotación recibe 401 tras reiniciar la aplicación.
- Copias: `copia` crea las dos bases y `restaurar` descifra con la clave nueva.
- CI: `gitleaks` y Semgrep en verde (salvo el caso del historial, punto 4 de «Secreto en el repositorio»).

## Comunicación y registro

- Registro en el `## Log` de la parte (formato en el [README](README.md)): qué secreto (por su nombre de variable, nunca el valor), dónde apareció, cuándo se rotó y qué se reinició.
- Si el secreto daba acceso a datos personales reales: el responsable valora la notificación del artículo 33 del RGPD.

## Lecciones

- ¿Por qué pudo salir? Añadir una prueba o una regla (por ejemplo, ampliar las comprobaciones de `test/deploy/produccion-local.test.ts` o de `gitleaks`).
- Revisar si el secreto se puede eliminar o acortar su vida.

## Pendiente

- **B1:** alertas de fallos de autenticación.
- **Sin tarea asignada:** ensayar en el entorno de pruebas la rotación de la clave de firma y `set-password` de `kcadm.sh` (no verificados en este stack).
- **Aviso de la Parte 8 (L24, A4):** la base conserva en su entorno las contraseñas de los roles aunque solo las usa al inicializar; tras rotar, el entorno de `db` queda con los valores nuevos al recrearse con `up -d`.

## Ensayo

No ensayado todavía.
