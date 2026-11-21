# ADR-001: Adoptar mcp-use como framework del servidor MCP

- **Estado:** Aceptado el 2026-11-21 por el responsable del proyecto («Sí, apruebo el ADR-001 tal cual»), como pide el criterio de la Parte 1: «El ADR-001 está escrito y revisado por ti».
- **Fecha:** 2026-11-21.
- **Evidencia:** `docs/auditoria-mcp-use.md` y las pruebas de `test/characterization/mcp-use/`.

## Contexto

El proyecto es una MCP App de tareas que más adelante manejará datos reales de horas por cliente (Etapa 4). El plan elige mcp-use (TypeScript) y pide verificarlo antes de confiarle la seguridad: «Un equipo profesional no adopta una capa de terceros en algo crítico sin verificarla».

La auditoría de mcp-use 2.12.3 dio este resultado:

- **Lo que protege bien:**
  - escucha en `127.0.0.1` por defecto, con validación de Host;
  - su verificador OAuth comprueba firma, emisor, `exp`, `aud` y `resource`, y rechaza `alg: none` y la confusión HS256;
  - el transporte sin estado cumple la especificación MCP 2026-07-28;
  - el servidor no sirve el Inspector por sí mismo;
  - la CSP de los widgets es restrictiva por defecto.
- **Lo que no protege, o deja en manos del host:**
  - sin `allowedOrigins` no valida Origin, y sus entradas ignoran esquema y puerto;
  - la visibilidad «solo App» y la separación modelo/widget dependen del host;
  - un nombre de herramienta repetido reemplaza a la anterior sin aviso;
  - los recursos se sirven a cualquier cliente;
  - una variable `CSP_*` amplía la CSP sin pasar por el código.

## Decisión

Adoptar **mcp-use 2.12.3** como framework del servidor, con versión exacta, con estas condiciones:

1. **La seguridad de negocio no se delega en mcp-use ni en el host.** Identidad, autorización, validación con Zod y escape de texto siguen en código propio (CLAUDE.md). La visibilidad «solo App» y `_meta` se tratan como etiquetas, nunca como controles.
2. **Las mitigaciones de la auditoría quedan asignadas a sus partes:**
   - Parte 4: CSP sin dominios externos, solo alias en el widget, comprobación por host y registro de herramientas que rechace nombres repetidos.
   - Parte 5: delimitar el contenido no fiable; prueba 3 dividida entre la declaración `visibility: ["app"]` y la comprobación manual.
   - Parte 6: middleware propio de Origin con orígenes exactos, `allowedHosts`, host explícito, y una prueba de que el arranque de producción no monta el Inspector (sustituye la suposición de que `NODE_ENV` lo apaga).
   - Parte 7: verificador OAuth con `algorithms` fijado, probado contra Keycloak, sin `oauthProxy`.
   - Parte 8: `MCP_URL` fijo, sin `CSP_*`, arranque sin `--with-inspector`.
   - Parte 13: descargas solo tras autorizar, o con enlace firmado de un solo uso.
3. **Las pruebas de caracterización se quedan como alarma.** `audited-versions.test.ts` obliga a repetir la auditoría antes de cualquier actualización de mcp-use, del SDK de MCP, de `ext-apps`, de `hono` o de `jose`.
4. **Control de catálogo (MCP-004) activo desde ya.** Cualquier cambio en las herramientas expuestas exige actualizar a mano `src/security/tool-catalog.json`, y queda visible en la revisión de la PR.

## Alternativas consideradas

| Alternativa | Ventajas | Inconvenientes | Por qué no |
| ----------- | -------- | -------------- | ---------- |
| SDK oficial de MCP (`@modelcontextprotocol/server`) y `ext-apps` directamente | Menos capas; es lo que mcp-use usa por dentro | Hay que escribir a mano el servidor HTTP, el registro de vistas, la CSP, el *bundling* de widgets y el Inspector; más código propio que mantener | El plan es aprender MCP Apps con mcp-use; las carencias encontradas se cubren con poco código propio |
| Otro framework de MCP Apps | — | No auditado; volver a empezar la Parte 1 | Sin un motivo que lo justifique |
| No adoptar ningún framework y esperar | — | Bloquea todo el plan | No aporta seguridad |

## Consecuencias

- **Positivas:**
  - se aprovecha lo que mcp-use hace bien: OAuth como servidor de recursos, transporte 2026-07-28, CSP y escucha local;
  - cada riesgo conocido tiene una prueba que lo documenta y una parte que lo mitiga.
- **Negativas:**
  - parte de la protección depende de código propio que hay que escribir y probar (middleware de Origin, registro sin duplicados);
  - cada actualización de mcp-use exige repetir la auditoría;
  - lo que depende del host (qué ve el modelo, visibilidad, apps móviles, varios servidores) sigue sin verificar hasta la Parte 4 y la Parte 9.
- **Cambios en el plan que propone la auditoría** (a confirmar por el responsable cuando llegue cada parte):
  - Parte 5, prueba 3: no se puede comprobar desde el servidor; se divide como indica la decisión 2.
  - Parte 6, prueba 9: el Inspector no depende de `NODE_ENV`; se prueba el comando de arranque de producción.
