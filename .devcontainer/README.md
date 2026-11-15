# Contenedor de desarrollo

Configuración de seguridad del proyecto: cualquier cambio en esta carpeta requiere la aprobación explícita del responsable (ver `CLAUDE.md`).

## Forma de trabajar

VS Code **no** se conecta al contenedor. Los ficheros se editan en Windows, con VS Code normal, sobre la carpeta del repositorio, que el contenedor ve en directo en `/workspace`. El agente, las pruebas y los commits se ejecutan **dentro** del contenedor, entrando con `docker compose exec`.

Motivo: al conectarse («Reopen in Container»), VS Code instala su servidor dentro y abre canales hacia Windows. Así llegaron al contenedor las credenciales de GitHub del equipo, primero por un `credential.helper` y después por `GIT_ASKPASS` junto con la sesión de GitHub de VS Code (Log L13–L15 de `odd/tasks/parte-00-entorno.md`). Con `docker compose exec` no hay puente: el contenedor no hereda variables ni canales de Windows. Por eso no existe `devcontainer.json`.

## Primer arranque

Desde la raíz del repositorio, en una terminal de Windows:

1. Crear `.env` (una sola vez): `bash scripts/dev/generar-env.sh` en Git Bash, que pone contraseñas aleatorias y no las muestra. También vale copiar `.env.example` y sustituir cada `CHANGE_ME`.
2. Construir y arrancar: `docker compose -f .devcontainer/docker-compose.yml up -d --build`

3. Iniciar sesión en Claude Code (una sola vez; queda en el volumen `home`): entra en el contenedor, ejecuta `claude`, abre en el navegador de Windows el enlace que muestra e introduce el código que te da la web. Nadie más debe ver ese código.

## Uso diario

Todos los comandos se lanzan desde la raíz del repositorio, en la terminal integrada de VS Code (PowerShell).

| Acción | Comando |
|---|---|
| Arrancar | `docker compose -f .devcontainer/docker-compose.yml up -d` |
| Entrar al contenedor | `docker compose -f .devcontainer/docker-compose.yml exec dev bash` |
| Salir del contenedor | `exit` |
| Apagar (conserva todo) | `docker compose -f .devcontainer/docker-compose.yml stop` |
| Recrear el contenedor limpio | `docker compose -f .devcontainer/docker-compose.yml down` y después `up -d` |

**Nunca** añadas `-v` a `down`: borra los volúmenes, incluida la base de datos.

## ¿En qué terminal estoy?

| Ves… | Estás en… |
|---|---|
| `PS C:\...\MCP_APP>` | Windows: desde aquí se lanza `docker compose` |
| `node@…:/workspace$` | Dentro del contenedor, entrado con `docker compose exec` |

Si VS Code muestra en la esquina inferior izquierda «Dev Container», está conectado al contenedor: vuelve con «Dev Containers: Reopen Folder Locally» y recrea el contenedor (`down` y `up -d`).

## Qué incluye

- Servicio `firewall`: cortafuegos de salida (`firewall/init-firewall.sh`). Es el único con permiso para tocar reglas de red (`NET_ADMIN`). Solo deja salir HTTPS hacia `registry.npmjs.org`, `api.anthropic.com`, `platform.claude.com` y `claude.ai`, y conexiones a `db:5432`. El DNS pasa por un filtro (`dnsmasq`) que solo responde por esos dominios y por `db`. Al arrancar se autocomprueba; si algo falla, se detiene y `dev` no arranca. Cambiar la lista requiere aprobación.
- Servicio `dev`: Node.js 26 LTS (imagen fijada por digest), usuario `node` sin privilegios, sin `sudo`, con `no-new-privileges`. No tiene red propia: usa la de `firewall` (`network_mode: service:firewall`), así que ni root dentro de `dev` puede cambiar las reglas. No monta el socket de Docker, `~/.ssh` ni credenciales del host. `node_modules` vive en un volumen.
- Herramientas del agente en `dev`, con versión exacta e instaladas como root (el usuario `node` no puede modificarlas): Claude Code 2.1.311, Gentle-AI 4.4.0 (solo los componentes `persona`, `engram` y `skills`, con su telemetría desactivada) y Engram 3.7.1. Gentle-AI y Engram se descargan con su huella sha256 fijada en el `Dockerfile`. Las actualizaciones automáticas están desactivadas.
- `/etc/claude-code/managed-settings.json` (de root, máxima precedencia): bloquea `--dangerously-skip-permissions` y el modo automático (Claude Code pregunta antes de cada acción que no esté permitida), deniega leer `.env` y editar la configuración de seguridad, desactiva la telemetría, los informes de error y los conectores de claude.ai.
- Dentro de `dev` son de solo lectura `.devcontainer/`, `.claude/` y `CLAUDE.md`, y `.env` aparece vacío (lo tapa `empty-env`). Se editan desde Windows.
- Volumen `home` (`/home/node`): sesión de Claude Code, configuración de Gentle-AI y memoria de Engram. Sobrevive a `down`/`up`. Borrarlo (`docker volume rm mcp-app-dev_home`) obliga a iniciar sesión de nuevo y recupera la configuración limpia de la imagen.
- Servicio `db`: PostgreSQL 18 (imagen fijada por digest), publicado solo en `127.0.0.1:5432`. Roles separados: `app_user` (aplicación), `identity_user` (servicio de identidad, dueño del esquema `identity`) y `keycloak_user` (base de datos `keycloak` aparte).

## Defensa adicional en VS Code (configuración de usuario en Windows)

Aunque no se use «Reopen in Container», se mantienen en el `settings.json` de usuario:

```json
"dev.containers.gitCredentialHelperConfigLocation": "none",
"dev.containers.copyGitConfig": false,
"dev.containers.dockerCredentialHelper": false
```

## Entrar como administrador

Dentro del contenedor no hay forma de ser root. Si lo necesitas, desde una terminal de Windows:

```
docker compose -f .devcontainer/docker-compose.yml exec -u root dev bash
```

Como root puedes inspeccionar, pero no instalar: el cortafuegos bloquea los repositorios de Debian. Lo permanente se añade al `Dockerfile` (cambio revisado), porque la construcción de la imagen no pasa por el cortafuegos.

Para ver las reglas del cortafuegos:

```
docker compose -f .devcontainer/docker-compose.yml exec firewall iptables -L -v -n
docker compose -f .devcontainer/docker-compose.yml logs firewall
```

## Conectarse a PostgreSQL desde Windows

Host `127.0.0.1`, puerto `5432`, con los usuarios y contraseñas de tu `.env`.
