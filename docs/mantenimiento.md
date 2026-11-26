# Mantenimiento

Plan V5, Parte 9, tarea 7: «Mantenimiento: Dependabot semanal; revisión mensual de las novedades de mcp-use y de la especificación MCP, volviendo a ejecutar las pruebas de caracterización.»

Este documento explica dos rutinas:

1. **Cada semana:** revisar las PR que abre Dependabot.
2. **Cada mes:** revisar las novedades de mcp-use y de la especificación MCP, y volver a ejecutar las pruebas de caracterización.

## 1. Revisión semanal de Dependabot

### Qué revisa Dependabot

La configuración está en `.github/dependabot.yml`. Cada lunes a las 06:00 (hora de Madrid) revisa:

| Ecosistema | Qué actualiza | Dónde |
|---|---|---|
| `npm` | Dependencias de `package.json` y `package-lock.json` | `/` |
| `github-actions` | Actions de los workflows, fijadas por SHA | `.github/workflows/` |
| `docker` | Imágenes base de los Dockerfile, fijadas por etiqueta y digest | `/`, `/.devcontainer`, `/deploy/keycloak` |
| `docker-compose` | Imágenes de los compose, fijadas por etiqueta y digest | `/deploy`, `/.devcontainer` |

Las versiones siguen siendo exactas: en npm, `versioning-strategy: increase` cambia `1.2.3` por `1.2.4`, nunca por un rango.

Dependabot **no** actualiza estas versiones, que se revisan a mano en la revisión mensual:

- Las imágenes que usa la CI dentro de `.github/workflows/ci.yml`: PostgreSQL (servicio), Trivy (`docker run`) y Semgrep (`container`).
- El binario de gitleaks de la CI (versión y SHA-256 en el propio workflow).
- La versión de Node de `.nvmrc`.

### Dónde aparecen las PR

- Dependabot abre las PR directamente en GitHub, contra `main`, desde ramas `dependabot/...`. No pasan por el equipo local.
- La CI se ejecuta en cada PR igual que en las nuestras: formato, lint, tipos, pruebas, auditoría de npm, Trivy, gitleaks y Semgrep.
- Las actualizaciones de seguridad (las que corrigen una vulnerabilidad conocida) también llegan como PR, aunque no sea lunes. Se activan en *Settings → Code security* del repositorio; este fichero solo controla las actualizaciones de versión.
- La fusión la hace el responsable desde la web de GitHub, como el resto de PR. Si hay que probar algo en local:
  1. En Windows: `git fetch origin`.
  2. Dentro del contenedor: crear una rama local desde `origin/dependabot/...` y ejecutar las comprobaciones (ver más abajo).
  3. Después de fusionar, sincronizar el contenedor como con cualquier otra PR.

### Cómo revisar cada PR

Para cada PR, en este orden:

1. **Registro de cambios.** Leer las notas de la versión que enlaza Dependabot. Buscar cambios incompatibles, cambios de seguridad y cambios de comportamiento por defecto.
2. **Versión exacta.** Comprobar en el diff que:
   - `package.json` sigue sin `^` ni `~`;
   - `package-lock.json` cambia solo lo esperado;
   - las actions siguen fijadas por SHA de 40 caracteres, con la etiqueta en el comentario;
   - las imágenes siguen con `@sha256:`.
3. **CI en verde.** No fusionar con ningún job en rojo. No se desactivan pruebas, reglas de lint ni tipos para que pase (CLAUDE.md).
4. **Trivy.** Si el job `image` falla por una vulnerabilidad nueva, corregirla (otra versión de la imagen o del paquete). Solo si no hay arreglo, añadir una excepción en `.trivyignore.yaml` con justificación y fecha de caducidad.
5. **Casos especiales.**
   - **mcp-use y sus paquetes** (`@mcp-use/*`, `@modelcontextprotocol/*`, `hono`, `jose`, `oauth4webapi`, `react`, `react-dom`): `test/characterization/mcp-use/audited-versions.test.ts` falla a propósito con cualquier cambio de versión. No se acepta la PR hasta hacer la revisión de la sección 2 con la versión nueva y actualizar la lista de versiones auditadas.
   - **Imagen de PostgreSQL:** si cambia la de `.devcontainer/docker-compose.yml`, cambiar también la del servicio de la CI, que debe ser la misma.
   - **Dependencias nuevas:** si una actualización arrastra un paquete nuevo en el lockfile, revisarlo como cualquier dependencia nueva (CLAUDE.md).
6. **Decisión.** Fusionar, o cerrar la PR con un comentario que diga por qué. Si se cierra para no recibir más esa versión, usar los comandos de Dependabot en la PR (`@dependabot ignore this minor version`, por ejemplo).

### Comprobaciones en local

Dentro del contenedor, en `/workspace`:

```bash
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
```

## 2. Revisión mensual de mcp-use y de la especificación MCP

Primera semana de cada mes, aunque Dependabot no haya propuesto nada.

### Qué revisar

1. **mcp-use:** las versiones publicadas desde la última revisión (notas de versión del repositorio oficial y de npm). Mirar sobre todo:
   - transporte HTTP;
   - OAuth;
   - validación de `Host` y `Origin`;
   - CSP de las vistas;
   - visibilidad de herramientas;
   - Inspector.
2. **Especificación MCP:** si hay versión nueva o borrador, y los cambios en transporte, autorización y seguridad. Hoy las pruebas describen la `2026-07-28`, y el servidor todavía acepta clientes de versiones anteriores (`legacy: "stateless"` en `index.ts`). Pendiente de la Parte 9: pasar a `legacy: "reject"` cuando los hosts hablen `2026-07-28`.
3. **MCP Apps** (`@modelcontextprotocol/ext-apps`): cambios en la visibilidad (`_meta.ui.visibility`) y en el dominio de las vistas.
4. **Versiones que Dependabot no cubre** (ver la sección 1).

### Pruebas de caracterización

Las pruebas de `test/characterization/mcp-use/` fijan cómo se comporta la versión auditada de mcp-use en los puntos de los que depende la seguridad del proyecto. Comando, dentro del contenedor y en `/workspace`:

```bash
npx vitest run test/characterization
```

| Fichero | Qué fija |
|---|---|
| `audited-versions.test.ts` | Versiones exactas auditadas (falla a propósito si cambian) |
| `h1-allowed-origins.test.ts` | Validación de `Origin` con `allowedOrigins` |
| `h2-view-visibility.test.ts` | Visibilidad de herramientas y vistas para el modelo |
| `h3-oauth.test.ts` | Validación de firma, emisor y caducidad en el OAuth integrado |
| `h4-inspector.test.ts` | Dónde se monta el Inspector y cómo se desactiva |
| `h5-stateless-transport.test.ts` | Transporte sin estado y especificación `2026-07-28` |
| `h6-listen-host.test.ts` | Interfaz de red por defecto |
| `h7-view-csp.test.ts` | CSP de las vistas |
| `h8-downloads.test.ts` | Descargas desde una vista |
| `h9-result-channels.test.ts` | Qué datos de un resultado llegan al modelo |
| `mcp001-multi-server.test.ts` | Envenenamiento de herramientas entre servidores (MCP-001) |
| `mcp004-tool-shadowing.test.ts` | Herramientas con el mismo nombre (MCP-004) |

Además, ejecutar la suite completa (`npm test`), porque las pruebas de `test/http/` también dependen de mcp-use.

Para probar una versión nueva antes de aceptarla: en una rama, cambiar la versión exacta (o partir de la PR de Dependabot), ejecutar las pruebas y comparar con la versión actual. Si una prueba de caracterización falla, **no se cambia la prueba para que pase**: se estudia el cambio de comportamiento, se decide si afecta a la seguridad y, si se acepta, se actualizan la prueba y `docs/auditoria-mcp-use.md` con el motivo.

### Qué registrar

Cada mes, una entrada breve (en el log de la parte activa o en `docs/auditoria-mcp-use.md`):

- fecha de la revisión;
- versión de mcp-use instalada y última publicada;
- versión de la especificación MCP descrita y última publicada;
- resultado de `npx vitest run test/characterization` y de `npm test`;
- cambios relevantes encontrados y decisión: actualizar, esperar o descartar, con el motivo;
- versiones revisadas a mano (imágenes de la CI, gitleaks, Node) y si alguna cambió.

Sin datos personales, datos reales de clientes ni secretos en el registro.

## 3. Caché de Trivy en la CI

El job `image` guarda en caché la base de datos de vulnerabilidades de Trivy (`actions/cache`), para que un fallo de red al descargarla no tumbe la CI:

- La clave cambia cada día. Si no hay copia del día, se restaura la del día anterior.
- Trivy la sigue actualizando cuando está desfasada: la caché no desactiva la actualización.
- La puerta no cambia: falla con vulnerabilidades altas o críticas, con las únicas excepciones de `.trivyignore.yaml`.
- Si alguna vez se sospecha que la caché está dañada, se borra desde *Actions → Caches* en GitHub y la siguiente ejecución descarga la base de nuevo.
