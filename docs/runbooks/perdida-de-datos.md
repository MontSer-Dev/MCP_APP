# Runbook: pérdida de datos

Requisito del plan: «pérdida de datos (restaurar copia)». Gravedad orientativa: G2 si hay copia válida reciente; G1 si no la hay o si afecta a identidades. Decide: el responsable del proyecto (en especial, sobrescribir una base o borrar un volumen). Convenciones de los comandos (`dc`, `$E`): [README](README.md).

## Alcance

- Tareas o registros de auditoría borrados o alterados por error, por un fallo o por un tercero.
- Pérdida o daño del volumen de PostgreSQL (`mcp-app-produccion_pgdata`), que guarda las dos bases: `mcp_app` (tareas, usuarios con su alias, auditoría e identidades) y `keycloak` (usuarios del realm).

## Qué hay hoy

Fuente: `deploy/copias/`, `deploy/docker-compose.yml` (perfil `operaciones`), `docs/configuracion.md` («Copias de seguridad») y la prueba manual de la Parte 8 (L22).

- `copia` (`deploy/copias/copia.sh`): copia **las dos bases**, cada una cifrada con la clave pública y con su resumen SHA-256, en `C:\mcp-app-copias`. Conserva las **7 últimas** de cada base y borra las más antiguas.
- `restaurar` (`deploy/copias/restaurar.sh`): es una **prueba de restauración**, no una recuperación. Comprueba el resumen de la copia de `mcp_app`, la descifra (gpg pide la frase de paso), la restaura en una base **aparte** (`mcp_app_restaurada`), compara identidades, alias y tareas con la base en uso y **borra la base restaurada al terminar**. Nunca escribe en la base de producción.
- La copia de `keycloak` se crea, pero **ningún script la restaura ni la comprueba** (Parte 8, A5; aviso R3/R4 de L25).
- Las copias diarias dependen de que el comando `copia` esté programado en el Programador de tareas de Windows (`docs/configuracion.md`). Lo que se pierde como máximo es lo escrito desde la última copia.

## Por qué importa restaurar las dos bases a la vez

El `subject` de cada persona es su identificador de usuario en Keycloak, y `identity.identities` traduce emisor y `subject` al identificador interno y, de ahí, al alias. Si se pierde el volumen y Keycloak arranca con una base vacía, reimporta el realm y crea `pepe` y `luis` **con identificadores nuevos**: al entrar, recibirían un identificador interno nuevo y no verían sus tareas (ALIAS-007). Por eso la base `keycloak` se restaura **antes** de arrancar Keycloak.

## Síntomas y detección

- Una persona no ve tareas que tenía, o ve 0 tareas tras entrar.
- La aplicación o `migrate` no arrancan (`dc ps -a`), o la base no está sana.
- `restaurar` termina con «DISTINTOS» sin que nadie haya cambiado nada desde la copia.
- Conteos que no cuadran:
  ```
  dc exec -T db bash -c 'PGPASSWORD=$POSTGRES_PASSWORD psql -U postgres --dbname=mcp_app' <<'SQL'
  SELECT (SELECT count(*) FROM app.tasks) AS tareas,
         (SELECT count(*) FROM app.users) AS usuarios,
         (SELECT count(*) FROM identity.identities) AS identidades,
         (SELECT max(occurred_at) FROM app.audit_events) AS ultima_auditoria;
  SQL
  ```
- **Pendiente (B1):** la comprobación de salud y las alertas de errores 5xx avisarán de una base caída.

## Impacto

Pérdida de las escrituras posteriores a la copia elegida. Si se restaura `mcp_app` sin `keycloak` (o al revés), identidades y alias pueden quedar desalineados.

## Contención

1. Parar la entrada y la aplicación para que no se escriba más sobre datos dañados:
   ```
   dc stop caddy app
   ```
   Si el daño afecta también a Keycloak: `dc stop keycloak`.
2. **Proteger las copias antes de hacer otra.** `copia` borra las más antiguas al pasar de 7: copiar antes la carpeta entera a otro sitio fuera del repositorio:
   ```
   mkdir -p /c/mcp-app-incidentes/<ID>
   cp -r /c/mcp-app-copias /c/mcp-app-incidentes/<ID>/copias
   ```
3. **No borrar el volumen dañado** mientras no haya una restauración comprobada: es la evidencia y, a veces, la única fuente de las escrituras recientes.

## Erradicación

Encontrar la causa antes de restaurar (si no, se repetirá):

- auditoría de las últimas escrituras por alias y resultado (consulta de «Síntomas» de [Token comprometido](token-comprometido.md));
- registro interno de la aplicación y de `migrate`: `dc logs --no-color --since 24h app migrate`;
- si la causa es un tercero, seguir antes [Token comprometido](token-comprometido.md) o [Secreto filtrado](secreto-filtrado.md).

## Recuperación

### 1. Elegir y comprobar la copia

Listar las copias disponibles (los nombres llevan la fecha en UTC, por ejemplo `mcp_app-20261124T201354Z.dump.gpg`):

```
ls /c/mcp-app-copias
```

Ejecutar la prueba de restauración con la clave privada montada (PowerShell; gpg pide la frase de paso; formato de la fecha en la sección 5 de `docs/ux/prueba-manual-parte-08.md`):

```
docker compose @E --profile operaciones run --rm restaurar <FECHA>
```

- Los pasos 1 a 3 (resumen SHA-256, descifrado y restauración en la base aparte) tienen que terminar bien: demuestran que la copia es íntegra y restaurable.
- El paso 4 **saldrá «DISTINTOS»** cuando la base en uso haya perdido datos, y el comando terminará con error. Aquí es lo esperado, no un fallo de la copia.

### 2. Restaurar sobre la producción

**Pendiente (sin script ni ensayo).** El repositorio no tiene todavía una recuperación sobre la base en uso, ni para `mcp_app` ni para `keycloak` (S9 de la Parte 9: «Restaurar también la copia de Keycloak (Parte 8, A5)»; sin tarea asignada en la tabla). Hasta que exista y se ensaye en el entorno de pruebas, el procedimiento es manual y lo ejecuta el responsable. Esquema **no ensayado**, que reutiliza los comandos de `restaurar.sh`:

1. Abrir una terminal en el servicio `restaurar`, que ya tiene montadas las copias (solo lectura) y la clave privada (PowerShell):
   ```
   docker compose @E --profile operaciones run --rm --entrypoint bash restaurar
   ```
2. Dentro, descifrar la copia como lo hace `restaurar.sh`:
   ```
   export GNUPGHOME=$(mktemp -d)
   gpg --batch --quiet --import /clave-privada/copias-privada.asc
   gpg --pinentry-mode loopback --quiet --decrypt --output /tmp/mcp_app.dump /copias/mcp_app-<FECHA>.dump.gpg
   ```
3. Restaurar sobre `mcp_app` **conservando dueños y permisos** (sin `--no-owner` ni `--no-acl`, a diferencia de la prueba): así el esquema `app` sigue siendo de `migrator_user`, `identity` de `identity_user` y `app_user` conserva solo sus permisos (sin `DELETE`):
   ```
   pg_restore --clean --if-exists --exit-on-error --dbname=mcp_app /tmp/mcp_app.dump
   rm -rf "$GNUPGHOME" /tmp/mcp_app.dump
   exit
   ```
4. La base `keycloak` se restauraría igual, con su copia `keycloak-<FECHA>.dump.gpg` y `--dbname=keycloak`, **antes** de arrancar Keycloak. No ensayado (A5).
5. Levantar el stack: `docker compose @E up -d` (`migrate` aplica lo que falte; es idempotente).

Si el volumen se perdió entero, `up -d` lo vuelve a crear con `01-roles.sh` y las contraseñas del fichero de secretos; en ese caso, levantar primero **solo** la base (`docker compose @E up -d db`), restaurar las dos bases y después el resto, para que Keycloak no reimporte el realm con identificadores nuevos.

## Verificación

- `dc ps`: todos los servicios `healthy` y `migrate` terminado con 0.
- Los conteos de «Síntomas» coinciden con lo esperado para la fecha de la copia.
- Una persona de prueba entra y ve **sus** tareas, sin las de otra (sección 4 de `docs/ux/prueba-manual-parte-08.md`): su identidad no se ha reasignado.
- Una prueba de restauración nueva sobre una copia recién hecha sale «iguales» en las tres comparaciones.
- Permisos del rol de la aplicación intactos (sin `DELETE` ni acceso a `identity`), como en Parte 8, L23.

## Comunicación y registro

- Registro en el `## Log` de la parte (formato en el [README](README.md)): copia usada (por su fecha), escrituras perdidas (periodo), resultado de cada comprobación.
- Avisar a las personas afectadas del periodo cuyas escrituras se han perdido, para que las repitan.
- Con datos personales reales (Etapa 4), una pérdida de disponibilidad también es una brecha: el responsable valora la notificación del artículo 33 del RGPD.

## Lecciones

- ¿La copia era lo bastante reciente? Revisar la programación diaria.
- ¿La restauración manual funcionó? Convertirla en script con sus pruebas y ensayarla en el entorno de pruebas.

## Pendiente

- **S9 de la Parte 9 (heredado de la Parte 8, A5), sin tarea asignada:** restaurar y comprobar la copia de `keycloak`.
- **Sin tarea asignada:** script de recuperación sobre la base en uso, con su ensayo.
- **Avisos de la Parte 8 (L25):** la prueba compara con la base en uso, no con la copia misma; `COPIAS_CONSERVAR` no se valida; pueden quedar ficheros parciales huérfanos.
- **B1:** alertas ante base caída o errores 5xx.

## Ensayo

No ensayado todavía.
