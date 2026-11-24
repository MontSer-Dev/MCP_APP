# Telemetría

Inventario de las herramientas del proyecto que pueden enviar datos de uso, y cómo se desactiva cada una. Origen: Plan V5, Parte 0, criterio V3: «las pruebas confirman que los ejemplos y la telemetría contienen solo datos sintéticos». Comprobado en la Parte 0 (T11, 2026-11-16) dentro del contenedor de desarrollo.

| Fuente | Destino | Cómo se desactiva | Evidencia |
| ------ | ------- | ----------------- | --------- |
| mcp-use (servidor) | PostHog (`eu.i.posthog.com`) | `MCP_USE_ANONYMIZED_TELEMETRY=false` en el servicio `dev` (`.devcontainer/docker-compose.yml`) y en `ci.yml` | `node_modules/mcp-use/dist/internal/usage.js`; prueba `src/privacy/telemetry-config.test.ts` |
| mcp-use en la producción local (Parte 8) | PostHog (`eu.i.posthog.com`) | La misma variable, fijada en la etapa final del `Dockerfile`. Además, la aplicación vive en la red `interna` de `deploy/docker-compose.yml`, sin salida a Internet | `test/deploy/docker-image.test.ts`; `test/deploy/produccion-local.test.ts` (red interna) |
| Keycloak y PostgreSQL (producción local) | — | No tienen salida: viven solo en la red interna | `deploy/docker-compose.yml`; `test/deploy/produccion-local.test.ts` |
| Caddy (producción local) | — | Caddy 2 no incluye telemetría (la tenía Caddy 1). Es el único servicio con salida (red `borde`); con `local_certs` no contacta con ninguna autoridad de certificación | `deploy/Caddyfile` |
| Inspector de mcp-use | PostHog, desde el navegador de Windows (fuera del cortafuegos) | La misma variable: el servidor inyecta `window.__MCP_USE_ANONYMIZED_TELEMETRY__ = false` en la página del Inspector | `curl` a la página del Inspector con el servidor en marcha (log de la Parte 0) |
| Generador `create-mcp-use-app` 2.1.1 | `add-skill.vercel.sh` (solo al instalar skills) | `--no-skills` al generar (T2); no forma parte del proyecto | Código del paquete |
| Claude Code | Telemetría, informes de error y actualizaciones | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` y `DISABLE_UPDATES=1` en `/etc/claude-code/managed-settings.json` (T1c) | `managed-settings.json` |
| Gentle-AI | `telemetry.gentlemanprogramming.com` | `gentle-ai telemetry disable` en la construcción de la imagen (T1c) | `gentle-ai telemetry status` → `disabled` |
| Engram | — | No envía telemetría | Sin URLs de telemetría en el binario |
| semgrep (CI) | Métricas de uso | `--metrics=off` (T6) | `.github/workflows/ci.yml` |
| vitest, eslint, prettier, typescript, typescript-eslint, lint-staged | — | No envían telemetría | Sin referencias en `node_modules` |
| npm | Registro de npm (aviso de versión nueva) | Se deja: no envía datos del usuario | `npm config get update-notifier` → `true` |

Defensa adicional: el cortafuegos del contenedor solo permite `registry.npmjs.org`, `api.anthropic.com`, `platform.claude.com` y `claude.ai`, así que el resto de destinos queda bloqueado aunque una herramienta intente enviar datos. No protege el navegador de Windows: por eso la variable del Inspector es obligatoria.

Datos sintéticos: `test/privacy/repository-synthetic-data.test.ts` recorre los ficheros versionados y falla si encuentra correos fuera de dominios reservados, DNI o NIE válidos, IBAN válidos, teléfonos españoles o tarjetas que pasan Luhn.

Pendiente para la Parte 10: completar la política de telemetría dentro del inventario de proveedores (Plan V5: «Completar inventario de proveedores, regiones, subencargados, retención, transferencias y política de telemetría»).
