# Contenedor de desarrollo

Configuración de seguridad del proyecto: cualquier cambio en esta carpeta requiere la aprobación explícita del responsable (ver `CLAUDE.md`).

## Forma de trabajar

VS Code **no** se conecta al contenedor. Los ficheros se editan en Windows, con VS Code normal, sobre la carpeta del repositorio, que el contenedor ve en directo en `/workspace`. El agente, las pruebas y los commits se ejecutan **dentro** del contenedor, entrando con `docker compose exec`.

Motivo: al conectarse («Reopen in Container»), VS Code instala su servidor dentro y abre canales hacia Windows. Así llegaron al contenedor las credenciales de GitHub del equipo, primero por un `credential.helper` y después por `GIT_ASKPASS` junto con la sesión de GitHub de VS Code (Log L13–L15 de `odd/tasks/parte-00-entorno.md`). Con `docker compose exec` no hay puente: el contenedor no hereda variables ni canales de Windows. Por eso no existe `devcontainer.json`.

## Primer arranque

Desde la raíz del repositorio, en una terminal de Windows:

1. Crear `.env` (una sola vez): `bash scripts/dev/generar-env.sh` en Git Bash, que pone contraseñas aleatorias y no las muestra. También vale copiar `.env.example` y sustituir cada `CHANGE_ME`.
2. Crear `.env.keycloak` (una sola vez, Parte 7): `bash scripts/dev/generar-env-keycloak.sh` en Git Bash. Copia de `.env` las credenciales de la base de datos de Keycloak y crea contraseñas aleatorias para el administrador y para los usuarios de prueba `pepe` y `luis`, sin mostrarlas. Plantilla: `.devcontainer/keycloak/env.example`.
3. Construir y arrancar: `docker compose -f .devcontainer/docker-compose.yml up -d --build`

4. Iniciar sesión en Claude Code (una sola vez; queda en el volumen `home`): entra en el contenedor, ejecuta `claude`, abre en el navegador de Windows el enlace que muestra e introduce el código que te da la web. Nadie más debe ver ese código.

## Keycloak (Parte 7)

- **Qué es:** el proveedor de identidad de desarrollo, el servicio `keycloak` (Keycloak 26.8.2, fijado por digest), que usa la base de datos `keycloak` de PostgreSQL.
- **Dónde está:** solo en el loopback de Windows, en `http://localhost:8180`. La consola de administración es `http://localhost:8180/admin`, con el usuario `admin` y la contraseña de `.env.keycloak`.
- **Realm `mcp-app-dev`:** se importa en el primer arranque desde `.devcontainer/keycloak/realm-mcp-app-dev.json`. Contiene:
  - los usuarios ficticios `pepe` y `luis`, con contraseña en `.env.keycloak`;
  - los scopes `tareas:leer` y `tareas:escribir`, con un mapeador de audiencia `http://localhost:3000/mcp`;
  - el cliente público `mcp-app-dev-cliente`, que exige PKCE S256;
  - tokens de acceso de 5 minutos.
- **Si cambias el fichero del realm:** la importación se salta si el realm ya existe. Hay que borrarlo en la consola, o recrear la base de datos `keycloak`, y reiniciar el servicio.
- **Cortafuegos:** el contenedor `dev` solo puede abrir `keycloak:8180`, para leer las claves públicas. El puerto de gestión (9000) queda bloqueado. Dentro de `dev`, `.env.keycloak` aparece vacío, como `.env`.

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

## Git: canal de un solo sentido

El `.git` de Windows es de **solo lectura** dentro del contenedor (montado en `/host-git`). El contenedor tiene su propio directorio de Git en el volumen `repo-git`. Motivo (revisión, hallazgo `R1-git-dir-host-escape`): si el contenedor pudiera escribir en el `.git` de Windows, podría plantar hooks o configuración (`core.fsmonitor`, `core.hooksPath`…) que Git ejecutaría **en Windows**, con tus credenciales de GitHub, al hacer `git push` o al ejecutar VS Code `git status`.

Dentro del contenedor:

| Acción | Comando |
|---|---|
| Preparar Git (la primera vez, o tras recrear `repo-git`) | `bash scripts/dev/git-contenedor.sh init` |
| Hacer commits | `git add …` y `git commit …`, como siempre (pasan por los hooks del contenedor) |
| Preparar una entrega | `bash scripts/dev/git-contenedor.sh deliver` (crea `.bundles/entrega.bundle`) |
| Actualizar tras importar en Windows | `bash scripts/dev/git-contenedor.sh sync` |

### Control antes de cada commit

`init` configura `core.hooksPath .githooks`, así que Git ejecuta `.githooks/pre-commit` en cada commit dentro del contenedor: lint-staged (ESLint y `prettier --check` sobre los ficheros preparados), `npm run typecheck` y `gitleaks git --pre-commit --staged --redact`. Si algo falla, el commit no se crea. `.githooks/` es de solo lectura dentro del contenedor, y el guardia no tiene interruptor para saltárselo. No se usa Husky: su lanzador permitía desactivar el hook con `HUSKY=0` o con `~/.config/husky/init.sh` (registro L44–L45 de `odd/tasks/parte-00-entorno.md`).

### Entregar commits (en Windows)

Escribe estos comandos tú mismo, desde la raíz del repositorio (PowerShell o Git Bash). **No** los conviertas en un script del repositorio: el contenedor puede modificar los ficheros del repositorio, y ejecutarlos en Windows reabriría el agujero. El paquete (`bundle`) es solo datos: sin hooks ni configuración.

```
git bundle verify .bundles/entrega.bundle
git fetch --update-head-ok .bundles/entrega.bundle parte-00/entorno:parte-00/entorno
git reset -q
git push origin parte-00/entorno
```

Cambia `parte-00/entorno` por la rama que indique `deliver`. `git reset -q` solo alinea el índice de Windows con el commit importado; no toca los ficheros. En Windows **no** uses `git checkout`, `git switch`, `git stash` ni `git reset --hard`: la carpeta de trabajo es la misma que usa el contenedor. Antes de recrear el volumen `repo-git`, entrega lo pendiente: los commits que no hayas importado se perderían.

### Abrir el proyecto en VS Code en modo restringido

VS Code en Windows también puede ejecutar código del proyecto (por ejemplo, la configuración de ESLint o tareas). Abre esta carpeta en **modo restringido**: «Workspaces: Manage Workspace Trust» → «Don't Trust». Así VS Code no ejecuta en Windows ficheros que el contenedor puede modificar.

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
- Dentro de `dev` son de solo lectura `.devcontainer/`, `.claude/`, `CLAUDE.md` y el `.git` de Windows (en `/host-git`), y `.env` aparece vacío (lo tapa `empty-env`). Se editan desde Windows.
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
