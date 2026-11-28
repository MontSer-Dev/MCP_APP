# Gestor de tareas y registro de horas (MCP App)

## 1. Descripción

MCP App de gestión de tareas y registro de horas construida con [mcp-use](https://github.com/mcp-use/mcp-use) en TypeScript. Funciona dentro de un chat con IA (Claude web, Claude Desktop o ChatGPT): el modelo llama a las herramientas del servidor y la persona trabaja con widgets interactivos que el host muestra en un marco aislado.

Es un proyecto de aprendizaje: el objetivo es dominar las MCP Apps de principio a fin (herramientas, widgets, comunicación con el host, seguridad y despliegue), y el gestor de tareas es el vehículo. Se construye por etapas, cada una sobre la anterior:

| Etapa | Qué funciona | Partes del plan |
| ----- | ------------ | --------------- |
| 1 | Ver y filtrar tareas dentro del chat | 0 a 4 |
| 2 | Crear, completar, editar y borrar tareas | 5 y 6 |
| 3 | Varios usuarios con inicio de sesión (Keycloak), HTTPS | 7 a 9 |
| 4 | Roles, catálogos, cronómetros, reparto de horas e informe mensual en Excel | 10 a 13 |

La fuente de verdad es el plan [docs/plan/Plan_MCP_App_V5.md](docs/plan/Plan_MCP_App_V5.md) (precedencia: decisiones V5 > Anexo V4 > Anexo V3 > texto base). Las reglas de trabajo y de seguridad están en [CLAUDE.md](CLAUDE.md).

## 2. Objetivos

- **Problema que resuelve:** imputar las horas de trabajo de los técnicos a clientes, subclientes, presupuestos y proyectos sin salir del chat, y obtener a final de mes un informe fiable. No es un registro de jornada ni una herramienta de evaluación del rendimiento (decisión D7).
- **Finalidad del desarrollo:** aprender a construir una MCP App segura con confianza cero en las instrucciones externas: el modelo propone, pero la identidad, la autorización y las reglas se aplican siempre en el servidor.
- **Usuarios destinatarios:** cuatro roles (decisiones D8 a D15):
  - **Técnico:** gestiona sus tareas y sus cronómetros.
  - **Responsable:** consulta, en solo lectura, lo suyo y lo de sus técnicos en las fechas en que estuvieron a su cargo.
  - **Administración:** consulta todo, gestiona presupuestos y cierra o reabre los meses.
  - **Dirección:** recibe resúmenes; el detalle por técnico exige indicar un motivo, que queda auditado.

## 3. Funcionalidades

Herramientas MCP registradas en el catálogo revisado ([src/security/tool-catalog.json](src/security/tool-catalog.json)):

- **Tareas:** `listar_tareas`, `crear_tarea`, `completar_tarea`, `editar_tarea` y `borrar_tarea` (estas dos, solo desde el widget; borrar exige un permiso de un solo uso), y `resumen_tareas`.
- **Cronómetros y horas:** `iniciar_tarea` y `parar_tarea` (hasta dos tareas en marcha por técnico; el tiempo coincidente se reparte a partes iguales), `corregir_sesion`, `anular_sesion`, `consultar_horas`, `mi_trabajo` y `mi_equipo`.
- **Catálogos:** `buscar_clientes`, `gestionar_catalogo` (clientes, subclientes, proyectos y bloques, con aviso de posibles duplicados y desactivación en lugar de borrado), `listar_presupuestos` y `gestionar_presupuestos` (solo Administración).
- **Informe mensual en Excel:** `generar_informe` (devuelve al modelo solo los totales) y `descargar_informe` (hojas Registro y Resumen, con neutralización de la inyección de fórmulas; el archivo no pasa por el modelo).
- **Widgets** (React, en [views/](views/)): «Lista de tareas», «Mi trabajo», «Mi equipo», «Informe mensual» y «Resumen de tareas».
- **Cierre de mes:** con el mes cerrado nadie modifica tareas ni horas (D11).
- **Operaciones fuera del chat:** importación única de catálogos desde Excel y asociación de técnicos con su responsable, como comandos de administración.

## 4. Stack tecnológico

- **Frontend:** widgets en React 19.3.1 servidos como recursos `ui://` por mcp-use y compilados en línea (`mcp-use build --inline`).
- **Backend:** Node.js 26.13.1 (mínimo 22.22.2), TypeScript 6.0.3 en modo estricto, mcp-use 2.12.3 (transporte HTTP sin estado), validación con Zod 4.6.7.
- **Base de datos:** PostgreSQL 18 con el cliente `pg` 8.23.1 y migraciones SQL propias.
- **Infraestructura:** Docker y Docker Compose; contenedor de desarrollo aislado con cortafuegos; imagen de producción distroless sin shell; Caddy 2.11.9 como proxy HTTPS; copias de seguridad cifradas con GPG.
- **Servicios externos:** Keycloak 26.8.2 como proveedor de identidad (OAuth 2.1 con PKCE); el host de IA (Claude o ChatGPT). Bibliotecas de Excel: `read-excel-file` 9.3.15 y `write-excel-file` 4.1.1.
- **Calidad y seguridad:** Vitest 5.1.1, fast-check, Testing Library, ESLint 10, Prettier 3, gitleaks, Trivy, Semgrep, Dependabot.

## 5. Arquitectura

Todo lo que llega al servidor se trata como no fiable: peticiones, argumentos, texto de las tareas y lo que decide el modelo. La seguridad de negocio vive en el servidor, en tres piezas propias: **validación** con Zod, **identidad** que sale solo del token validado y **autorización** centralizada que deniega por defecto.

```mermaid
flowchart LR
  subgraph Host["Zona no controlada: host"]
    U["Persona usuaria"]
    M["Modelo (LLM)"]
    W["Widget en marco aislado"]
  end
  subgraph Servidor["Servidor (zona de confianza)"]
    T["Transporte MCP (mcp-use)"]
    S["Seguridad: Origin/Host, token,<br/>Zod, authorize(), auditoría"]
    D["Dominio (sin mcp-use)"]
    P["Persistencia (consultas parametrizadas)"]
  end
  DB[("PostgreSQL")]
  K["Keycloak"]
  U --> M
  M -- "tools/call" --> T
  W -- "tools/call" --> T
  T --> S --> D --> P --> DB
  S -- "claves públicas (JWKS)" --> K
  T -- "resultados y recurso ui://" --> W
```

Capas y dependencias (arquitectura hexagonal):

- **`src/domain`:** reglas de negocio e interfaces de los repositorios (puertos). No importa nada de mcp-use, de PostgreSQL ni de Zod; una prueba lo comprueba.
- **`src/persistence`:** implementaciones de los puertos en PostgreSQL y en memoria; ambas pasan las mismas pruebas de contrato.
- **`src/mcp`:** borde del protocolo: contratos Zod, herramientas, proyecciones con solo los campos autorizados.
- **`src/security`:** `authorize`, la única función que decide permisos; permisos de un solo uso; catálogo de herramientas.
- **`src/auth`:** verificación del token y resolución de la identidad por emisor y `subject`.

En el chat solo circula el alias del técnico (`TEC-0001`); el `tecnico_id` se queda en el servidor. Detalle completo, límites de confianza y flujos: [docs/arquitectura.md](docs/arquitectura.md). Decisiones: [docs/adr/](docs/adr/).

## 6. Requisitos previos

- **Sistema operativo:** Windows 11 con Docker Desktop (entorno de referencia del proyecto); también vale Linux o macOS con Docker.
- **Versiones de software:** Docker y Docker Compose; Git (en Windows, Git Bash para los scripts `.sh`); Node.js 26.13.1 (fijado en [.nvmrc](.nvmrc)) dentro del contenedor.
- **Dependencias:** todas fijadas con versión exacta en [package.json](package.json) y `package-lock.json`; se instalan con `npm ci`. Las imágenes Docker están fijadas por digest.
- **Permisos necesarios:** poder ejecutar Docker; una cuenta de Claude para usar Claude Code dentro del contenedor y para probar en Claude Desktop. Ningún secreto se guarda en el repositorio.

## 7. Instalación

Se trabaja dentro del contenedor de desarrollo; los ficheros se editan en Windows y el contenedor los ve en `/workspace`. Guía completa: [.devcontainer/README.md](.devcontainer/README.md).

1. Clonar el repositorio:

   ```bash
   git clone <url-del-repositorio>
   cd MCP_APP
   ```

2. Crear `.env` con contraseñas aleatorias que no se muestran (Git Bash):

   ```bash
   bash scripts/dev/generar-env.sh
   ```

3. Crear `.env.keycloak` para el Keycloak de desarrollo:

   ```bash
   bash scripts/dev/generar-env-keycloak.sh
   ```

4. Construir y arrancar el contenedor:

   ```bash
   docker compose -f .devcontainer/docker-compose.yml up -d --build
   ```

5. Entrar en el contenedor, preparar Git e instalar dependencias:

   ```bash
   docker compose -f .devcontainer/docker-compose.yml exec dev bash
   bash scripts/dev/git-contenedor.sh init
   npm ci
   npm run migrate
   ```

## 8. Configuración

- **Variables de entorno:** todas se validan con Zod al arrancar; un valor no válido detiene el servidor con un mensaje que nombra la variable sin repetir su valor. Referencia completa: [docs/configuracion.md](docs/configuracion.md). Las principales:
  - Servidor HTTP: `HOST`, `PORT`, `ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `MAX_BODY_BYTES` y los límites `RATE_LIMIT_PER_MINUTE`, `PERSON_RATE_LIMIT_PER_MINUTE`, `WRITE_LIMIT_PER_MINUTE`, `WRITE_LIMIT_PER_DAY`.
  - Autenticación (obligatorias): `OAUTH_ISSUER`, `OAUTH_JWKS_URL`, `MCP_RESOURCE_URL`.
  - Persistencia: `PERSISTENCE` (`postgres` o `memory`, obligatoria); con `postgres`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `APP_DB_USER`, `APP_DB_PASSWORD`, `IDENTITY_DB_USER`, `IDENTITY_DB_PASSWORD`.
  - Migraciones: `MIGRATOR_DB_USER`, `MIGRATOR_DB_PASSWORD`.
  - Producción: `NODE_ENV=production` (lo fija la imagen) exige HTTPS, `PERSISTENCE=postgres`, `MCP_URL` y `ALLOWED_ORIGINS` explícitos.
- **Ficheros de configuración:**
  - [.env.example](.env.example): plantilla de credenciales de PostgreSQL y Keycloak (solo valores `CHANGE_ME`).
  - [deploy/docker-compose.yml](deploy/docker-compose.yml) y [deploy/Caddyfile](deploy/Caddyfile): producción local.
  - [deploy/keycloak/realm-mcp-app.json](deploy/keycloak/realm-mcp-app.json): realm de producción; [.devcontainer/keycloak/](.devcontainer/keycloak/): realm de desarrollo.
- **Servicios externos:** para usar el servidor desde Claude sin que un texto malicioso active otros conectores, sigue [docs/configuracion-claude-segura.md](docs/configuracion-claude-segura.md).

## 9. Ejecución

- **Entorno de desarrollo** (dentro del contenedor):

  ```bash
  npm run dev
  ```

  Arranca el servidor con recarga y el Inspector de mcp-use. El Keycloak de desarrollo queda en `http://localhost:8180` con los usuarios ficticios `pepe` y `luis`.

- **Entorno de pruebas:** el entorno desechable `mcp-app-pruebas`, con sus secretos fuera del repositorio (`C:\mcp-app-pruebas\.env.pruebas`) y los ajustes de [deploy/pruebas/](deploy/pruebas/). Es el único donde se hacen las pruebas de seguridad (ZAP), de carga (k6) y de alertas, nunca contra producción.

- **Entorno de producción** (local, detrás de Caddy en `https://localhost`):

  ```powershell
  bash scripts/deploy/generar-env-produccion.sh /c/mcp-app-produccion/.env.produccion
  docker compose --env-file C:\mcp-app-produccion\.env.produccion -f deploy/docker-compose.yml up -d --build
  ```

  El servicio `migrate` aplica las migraciones antes de que arranque la aplicación.

## 10. Estructura del proyecto

```text
index.ts             Punto de entrada: crea el servidor y conecta las piezas (sin lógica)
src/
  domain/            Reglas de negocio: tareas, catálogos, sesiones, horas, periodos, informe
  persistence/       Repositorios PostgreSQL y en memoria, y la herramienta de migraciones
  mcp/               Herramientas MCP, contratos Zod y proyecciones de respuesta
  security/          authorize(), permisos de un solo uso, catálogo de herramientas, filtro de npm audit
  auth/              Verificación de tokens, rol e identidad del llamante
  http/              Guardia de Origin, límites de tamaño y frecuencia, ruta de descarga del informe
  xlsx/              Escritura del Excel y neutralización de fórmulas
  import/            Importación única de catálogos desde Excel (comando local)
  admin/             Comando de asociación de técnicos con su responsable
  config/            Configuración validada al arrancar
  observability/     Registro interno sin datos sensibles
  privacy/           Comprobaciones de datos sintéticos y de telemetría
views/               Widgets React (lista-tareas, mi-trabajo, mi-equipo, informe-mensual, resumen-tareas)
test/                Pruebas, con la misma estructura que src/
migrations/          Migraciones SQL de los esquemas app e identity
deploy/              Producción local: compose, Caddy, Keycloak, PostgreSQL, copias y entorno de pruebas
scripts/             Utilidades de desarrollo, despliegue, monitorización y pruebas
docs/                Plan, arquitectura, ADR, seguridad, privacidad, runbooks y guías
odd/tasks/           Documento de trabajo de cada parte (metodología ODD)
laboratorio/         Servidores MCP de laboratorio para pruebas adversariales
.devcontainer/       Contenedor de desarrollo aislado (configuración de seguridad)
.github/             CI, Dependabot y plantilla de PR
.githooks/           Hook pre-commit: lint-staged, typecheck y gitleaks
```

## 11. Base de datos

- **Motor y versión:** PostgreSQL 18 en todos los entornos (ADR-002, decisión D6), con roles separados: migraciones, aplicación (sin `DELETE`), identidad y Keycloak (con su propia base de datos).
- **Migraciones:** ficheros SQL versionados en [migrations/app/](migrations/app/) (001 a 010) y [migrations/identity/](migrations/identity/). No las aplica el servidor: se aplican antes con `npm run migrate`, con el rol de migraciones.
- **Inicialización:** [deploy/postgres/init/01-roles.sh](deploy/postgres/init/01-roles.sh) crea los roles en el primer arranque del contenedor de la base.
- **Modelo de datos:** tareas, usuarios, auditoría de eventos y de cambios, periodos mensuales, asignaciones técnico-responsable, catálogos (clientes, subclientes, proyectos, bloques, presupuestos), sesiones de trabajo e identidades (emisor y `subject`, en un esquema que la aplicación no puede leer). Borrado lógico y auditoría en la misma transacción que el cambio. Diagrama y reglas: [docs/arquitectura.md](docs/arquitectura.md#modelo-de-datos).

## 12. API e integraciones

- **Endpoints:**
  - `POST /mcp`: punto MCP (JSON-RPC sobre HTTP) por el que viajan todas las herramientas y los recursos `ui://`.
  - `GET /descargas/<código>` y `GET /descargas/retorno`: descarga del informe Excel en el navegador, protegida con un permiso de un solo uso e inicio de sesión en Keycloak.
- **Autenticación:** OAuth 2.1 con tokens de Keycloak. Sin token, el servidor responde 401 con sus metadatos de recurso protegido; cada token se verifica (firma, `iss`, `exp`, `aud`, algoritmos fijados) y el rol se lee de `realm_access.roles`.
- **Documentación Swagger / OpenAPI:** no aplica; el contrato son las herramientas MCP, con sus esquemas Zod en `src/mcp/*-contracts.ts` y su lista revisada en [src/security/tool-catalog.json](src/security/tool-catalog.json).
- **Servicios externos:** Keycloak (identidad) y el host de IA. La aplicación vive en una red interna sin salida a Internet.

## 13. Seguridad

- **Autenticación y autorización:** la identidad sale solo del contexto autenticado, nunca de los argumentos ni del widget. Toda lectura o escritura pasa por `authorize` ([src/security/authorization.ts](src/security/authorization.ts)), que deniega por defecto. Roles y permisos: [docs/roles-y-permisos.md](docs/roles-y-permisos.md).
- **Gestión de secretos:** nunca en el código ni en la imagen; por variables de entorno desde ficheros fuera del repositorio. gitleaks en el hook pre-commit y en la CI.
- **Protección de datos:** al modelo solo llegan los campos autorizados (D1) y el alias del técnico; nunca nombres, `tecnico_id`, `subject` ni tokens. Todo texto del widget se escapa y el contenido de las tareas se trata como dato no fiable. Documentación RGPD en [docs/privacidad/](docs/privacidad/).
- **Modelo de amenazas y verificación:** [docs/amenazas.md](docs/amenazas.md), [docs/seguridad/](docs/seguridad/) (matriz de requisitos, ASVS nivel 1, ZAP, carga).
- **Comunicación de vulnerabilidades:** el repositorio es privado y no tiene todavía un `SECURITY.md`. Comunica cualquier vulnerabilidad directamente al responsable del proyecto, sin abrir una incidencia pública. Procedimientos de incidentes: [docs/runbooks/](docs/runbooks/).

## 14. Testing

Se trabaja con TDD estricto: primero la prueba, se ve fallar, después el código mínimo y la refactorización.

- **Pruebas unitarias:** dominio, seguridad, contratos, proyecciones y widgets (Vitest, jsdom, Testing Library y pruebas basadas en propiedades con fast-check). Los repositorios se prueban con contratos comunes en memoria.
- **Pruebas de integración:** ficheros `*.integration.test.ts`, contra PostgreSQL; pruebas de caracterización de mcp-use en `test/characterization/`.
- **Comandos de ejecución:**

  ```bash
  npm test               # todas las pruebas
  npm run lint           # ESLint sin avisos
  npm run typecheck      # tipos
  npm run format:check   # formato
  ```

La CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) ejecuta en cada PR: auditoría de npm, formato, lint, tipos, pruebas con PostgreSQL, gitleaks, construcción de la imagen y análisis con Trivy y Semgrep.

## 15. Despliegue

- **Infraestructura necesaria:** un equipo con Docker. El compose de [deploy/](deploy/) levanta `caddy` (único servicio expuesto, en `127.0.0.1:80/443`), `app`, `migrate`, `db` y `keycloak`, todos con sistema de ficheros de solo lectura y sin capacidades del kernel. El perfil `operaciones` añade `copia`, `restaurar`, `claves`, `importar` y `equipos`.
- **Procedimiento de despliegue:** generar los secretos fuera del repositorio, `docker compose ... up -d --build` (ver sección 9) y confiar en el certificado raíz de Caddy. Detalle: [docs/configuracion.md](docs/configuracion.md#producción-local-parte-8-c1).
- **Procedimiento de rollback:** volver a la versión sana del código con un commit normal y reconstruir la imagen. Para datos, existen copias cifradas y una prueba de restauración en una base aparte; la restauración sobre la base en uso todavía es manual y no está ensayada ([docs/runbooks/perdida-de-datos.md](docs/runbooks/perdida-de-datos.md)).

## 16. Logs y monitorización

- **Ubicación de logs:** salida estándar de cada contenedor (`docker logs`). La aplicación escribe una línea por petición (registrador de mcp-use en nivel `info`) y un registro interno en JSON para eventos como `token_rechazado` o `error_interno`, sin datos sensibles. La auditoría de negocio va a las tablas `app.audit_events` y `app.audit_changes`.
- **Niveles de registro:** en producción `MCP_USE_LOG_LEVEL` solo admite `info` o vacío; `debug` y `trace` volcarían contenido de tareas.
- **Herramientas de monitorización:** healthchecks de Docker y scripts de [scripts/monitorizacion/](scripts/monitorizacion/) que vigilan salud, picos de 5xx, respuestas 429 y fallos de autenticación. Detalle y pendientes: [docs/monitorizacion.md](docs/monitorizacion.md).

## 17. Resolución de problemas

| Síntoma | Causa probable y solución |
| ------- | ------------------------- |
| «El servidor no está configurado: NOMBRE.» | Falta o no es válida esa variable. Revisa [docs/configuracion.md](docs/configuracion.md). |
| El servidor no arranca con `LOCAL_DEMO_DATA=true` | Solo se admite con `PERSISTENCE=memory`, para no sembrar datos ficticios en una base real. |
| Cambios en el realm de Keycloak que no se aplican | La importación se salta si el realm ya existe: bórralo en la consola o recrea la base `keycloak` y reinicia. |
| Producción y pruebas no arrancan a la vez | Comparten los puertos 80 y 443 del borde: solo puede estar en marcha uno. |
| `curl` en Windows falla contra `https://localhost` | Añade `--ssl-no-revoke`: la autoridad local de Caddy no publica lista de revocación. |
| Un commit se rechaza | El hook pre-commit (lint-staged, typecheck, gitleaks) encontró un problema: corrígelo, nunca lo saltes. |

Nunca uses `docker compose config` con el fichero de secretos (muestra los valores) ni `down -v` en el contenedor de desarrollo (borra la base de datos).

## 18. Roadmap

Las 14 partes del plan (0 a 13) están desarrolladas. Quedan pendientes, según la documentación:

- Restauración automatizada y ensayada sobre la base en uso, incluida la copia de Keycloak.
- Rotación de registros de los contenedores y registro de la tarea programada de alertas, con su prueba controlada.
- Comprobaciones manuales abiertas: widgets y descarga del informe en clientes reales, Excel real de Administración, rendimiento con grandes volúmenes.
- Herramienta para el cierre de mes desde la App.
- Puertas de aprobación del Anexo V4.8 antes de usar datos reales (hasta entonces, solo datos ficticios).

## 19. Contribución

- **Convenciones de código:** TypeScript estricto; funciones pequeñas y nombres claros; el dominio no importa nada de mcp-use; toda entrada se valida con Zod; prohibido desactivar pruebas, reglas de lint, tipos o hooks (`any`, `ts-ignore`, `eslint-disable`, `--no-verify`). Dependencias nuevas solo con aprobación y con versión exacta.
- **Estrategia de ramas:** una rama y una PR por parte, con commits por unidad de trabajo. Si una parte queda abierta, la rama siguiente sale de ella (encadenada), no de `main`. Los commits se hacen dentro del contenedor; el push y las PR se hacen desde Windows.
- **Convenciones de commits:** [Conventional Commits](https://www.conventionalcommits.org/), commits pequeños.

Reglas completas: [CLAUDE.md](CLAUDE.md).

## 20. Versionado

Versión actual: **0.1.0** (campo `version` de [package.json](package.json)). Todavía no existe `CHANGELOG.md`: el historial de cambios está en los commits y en los documentos de cada parte en [odd/tasks/](odd/tasks/).

## 21. Licencia

Proyecto privado (`"private": true` en `package.json`), sin licencia de uso publicada. Todos los derechos reservados a sus autores; no se permite su uso, copia ni distribución sin autorización expresa.
