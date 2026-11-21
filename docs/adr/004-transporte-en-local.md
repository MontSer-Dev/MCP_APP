# ADR-004: Transporte en local

- **Estado:** Aceptado el 2026-11-21 por el responsable del proyecto («Sí, apruebo los tres ADR»).
- **Fecha:** 2026-11-21.
- **Origen (Plan V5, Parte 2):** «Escribir los ADR de las decisiones abiertas: […] y transporte en local (stdio o HTTP)». Prompt: «compara al menos dos alternativas con ventajas, inconvenientes e implicaciones de seguridad».

## Contexto

En MCP hay dos transportes: **stdio**, en el que el host arranca el servidor como un proceso hijo y hablan por la entrada y la salida estándar, y **HTTP** (Streamable HTTP), en el que el servidor escucha en un puerto.

Hechos comprobados:

- **mcp-use 2.12.3 solo sirve por HTTP.** El código del servidor (`dist/index-node.js`) no menciona `stdio` ni una sola vez; la CLI solo lo usa para procesos auxiliares.
- Lo verificado en la Parte 1 para HTTP:
  - escucha en `127.0.0.1` por defecto y valida Host (H6);
  - el transporte sin estado cumple la especificación 2026-07-28 (H5);
  - el Inspector lo monta la CLI en `mcp-use dev` (H4).
- La producción (Parte 8) será HTTP detrás de un proxy con HTTPS.

## Alternativas

| Alternativa | Ventajas | Inconvenientes | Seguridad |
| ----------- | -------- | -------------- | --------- |
| **A. HTTP en 127.0.0.1 (lo que da mcp-use)** | Es el único transporte de mcp-use: sin código extra. El mismo transporte en local y en producción, así que lo que se prueba en local vale para producción. El Inspector y las pruebas de la Parte 1 ya funcionan así | Hay un puerto abierto en la máquina, aunque solo en la interfaz local | Superficie de red local: cualquier proceso o página web de la máquina puede intentar conectarse. Mitigado con la escucha en 127.0.0.1 (H6), la validación de Host y el middleware propio de Origin (H1, AM-09; Parte 6, pruebas 2 a 4) y, desde la Etapa 3, el token |
| **B. stdio** | Sin puerto: solo el host que arranca el proceso puede hablar con él. No hay DNS rebinding | **mcp-use no lo ofrece:** habría que montar un segundo punto de entrada con el SDK oficial directamente (otra dependencia directa) y mantener dos transportes. Lo probado en local no sería lo que corre en producción. El Inspector de mcp-use no serviría tal cual | Elimina los riesgos de red local, pero duplica la superficie de código y deja sin probar en local el transporte real (HTTP), que es donde están AM-09 y AM-10 |

## Decisión propuesta

**Alternativa A: HTTP en 127.0.0.1 también en local.**

Motivos:

1. **Es lo que ofrece la base adoptada** (ADR-001); stdio exigiría salir de mcp-use.
2. **Un solo transporte**: las defensas de red (Origin, Host, límites, token) se prueban en local exactamente como funcionarán en producción.
3. **Sus riesgos ya están identificados y asignados**: AM-09 y AM-10, Parte 6.

## Consecuencias

- **Parte 6:** host `127.0.0.1` fijado de forma explícita (no se confía en el valor por defecto; CLAUDE.md pide configuración explícita), `allowedHosts`, middleware propio de Origin y límites de peticiones.
- **En el contenedor de desarrollo** el servidor escucha dentro de su red y el cortafuegos publica el puerto 3000 solo en `127.0.0.1` del equipo (Parte 0).
- **Si un host futuro exigiera stdio**, se revisa este ADR; no hay ninguno previsto en el plan (Claude web, Claude Desktop y ChatGPT, Parte 9).
