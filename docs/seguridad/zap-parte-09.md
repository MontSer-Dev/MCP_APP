# OWASP ZAP contra el entorno de pruebas (Parte 9, A1)

Resultado del paso 1 de la Parte 9: «Ejecutar OWASP ZAP contra un entorno de pruebas (nunca contra producción) y corregir los hallazgos relevantes». Criterio de aceptación: «ZAP no reporta hallazgos altos sin corregir o justificar».

**Veredicto:** ZAP no reporta ningún hallazgo alto. Los avisos medios y bajos están corregidos, asignados a A4 (borde) o justificados abajo. Las reglas de inyección del análisis activo no llegaron a ejecutarse. Ese hueco se cubre con las pruebas automáticas y queda como riesgo residual (sección 5).

## 1. Entorno y herramienta

| Elemento | Valor |
|---|---|
| Herramienta | Imagen oficial `ghcr.io/zaproxy/zaproxy` 2.17.0, fijada por digest `sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af`. Se ejecuta en Docker y no es una dependencia del proyecto. |
| Entorno | `deploy/docker-compose.yml` con `-p mcp-app-pruebas`, con volúmenes, redes y secretos propios (`C:\mcp-app-pruebas\.env.pruebas`) y usuarios ficticios. La producción local no se toca. |
| Red | ZAP comparte la red del Caddy de pruebas (`--network container:mcp-app-pruebas-caddy-1`): para ZAP, `https://localhost` es ese Caddy. |
| Diferencias con la producción local | Solo en pruebas, aprobadas por el responsable: el cliente `zap-pruebas` de Keycloak, que admite el flujo de contraseña, y los límites de peticiones y de escrituras elevados (`deploy/pruebas/docker-compose.zap.yml`). |
| Informes | Fuera del repositorio, en `C:\mcp-app-pruebas\zap\`. Contienen datos ficticios y un registro con el token de un usuario ficticio. |

### Cómo repetirlo (Git Bash, desde la raíz del repositorio)

1. Generar los secretos de pruebas: `bash scripts/deploy/generar-env-produccion.sh /c/mcp-app-pruebas/.env.pruebas`.
2. Arrancar el entorno: `docker compose -p mcp-app-pruebas --env-file /c/mcp-app-pruebas/.env.pruebas -f deploy/docker-compose.yml -f deploy/pruebas/docker-compose.zap.yml up -d --build`.
3. Crear el cliente de ZAP: `bash scripts/pruebas/crear-cliente-zap.sh`.
4. Análisis base: `zap-baseline.py` contra `https://localhost/` y contra la URL de inicio de sesión del realm, con la misma imagen y la misma red.
5. Análisis de API: `bash scripts/pruebas/zap-api.sh`.

## 2. Hallazgo corregido durante el análisis

| Hallazgo | Corrección |
|---|---|
| Caddy cortaba el TLS (`internal_error`) a los clientes que no envían SNI. Java no lo envía para nombres sin punto como `localhost`, así que ZAP no podía ni conectarse. | `default_sni localhost` en `deploy/Caddyfile`, con su prueba en `test/deploy/produccion-local.test.ts`. |

## 3. Resultados

| Análisis | Alcance | FAIL | Avisos | Reglas superadas |
|---|---|---|---|---|
| Base | `/` | 0 | 3 (bajo e informativos) | 68 |
| Base | Página de inicio de sesión de Keycloak (realm `mcp-app`) | 0 | 16 (medios, bajos e informativos) | 55 |
| API | 5 herramientas MCP y 2 rutas de metadatos OAuth, con el token de pepe | 0 | 5 (bajos) | 119 |

Comprobaciones hechas durante el análisis de API:

- **Aislamiento:** ZAP atacó con el token de pepe una tarea de luis (`completar_tarea`, `editar_tarea` y `borrar_tarea`). Después la tarea seguía pendiente, con el mismo título y sin modificar.
- **Datos no fiables:** las cargas de ataque que ZAP consiguió guardar, como `${7*7}{{7*7}}` o una redirección `5;URL=…`, quedaron como texto literal. No se evaluaron.

## 4. Triaje de avisos

| Aviso (ID de ZAP) | Riesgo | Dónde | Decisión |
|---|---|---|---|
| Strict-Transport-Security Header Not Set (10035) | Bajo | Todo el borde | **Corregido en A4** (`0e1985e`): HSTS de un año en Caddy. `test/deploy/borde.test.ts`, «Caddy envía HSTS de un año, sin includeSubDomains ni preload (localhost)». |
| X-Content-Type-Options Header Missing (10021) | Bajo | Metadatos OAuth | **Corregido en A4** (`0e1985e`): `nosniff` en todas las respuestas del borde. `test/deploy/borde.test.ts`, «nosniff y Referrer-Policy en todas las respuestas, con los mismos valores que la aplicación». |
| Cross-Origin-Resource-Policy, Cross-Origin-Opener-Policy y Cross-Origin-Embedder-Policy (90004) | Bajo | `/mcp` y Keycloak | **Corregido en A4** (`0e1985e`) en parte: CORP `same-origin` en todo el borde y COOP `same-origin` fuera de `/auth` (`test/deploy/borde.test.ts`, «Cross-Origin-Resource-Policy same-origin en todas las respuestas» y «COOP same-origin solo fuera de /auth: no rompe un inicio de sesión en ventana emergente»). **Justificado:** sin COOP en `/auth`, porque cortaría un inicio de sesión en ventana emergente, y sin COEP en ningún sitio, porque nada necesita aislamiento entre orígenes y obligaría a marcar cada recurso de los temas de Keycloak (`docs/configuracion.md`, «Cabeceras que pone Caddy»; prueba «sin Cross-Origin-Embedder-Policy (justificado en docs/configuracion.md)»). |
| Permissions Policy Header Not Set (10063) | Bajo | Keycloak | **Corregido en A4** (`0e1985e`): `Permissions-Policy` en todo el borde. `test/deploy/borde.test.ts`, «Permissions-Policy niega las funciones del navegador que nadie usa». |
| Cross-Domain Misconfiguration (10098) | Bajo | Metadatos OAuth | **Justificado.** Son metadatos públicos (RFC 9728 y RFC 8414), sin credenciales ni datos de usuario, pensados para que cualquier cliente los descubra. |
| Unexpected Content-Type was returned (100001) | Informativo | `/mcp` | **Justificado.** El transporte HTTP de MCP responde con `text/event-stream`. |
| CSP: unsafe-inline, comodín y directiva sin respaldo (10055) | Medio | Páginas de Keycloak | **Justificado.** Es la política de los temas oficiales de Keycloak, que necesitan estilos y scripts en línea. La aplicación no sirve HTML propio. |
| Absence of Anti-CSRF Tokens (10202) | Medio | Formulario de inicio de sesión de Keycloak | **Falso positivo.** Keycloak liga el formulario a la sesión con `session_code`, `execution` y `tab_id`, que ZAP no reconoce como token. |
| Cookie with SameSite Attribute None (10054) y Cookie No HttpOnly Flag (10010) | Bajo | Cookies de Keycloak | **Justificado.** Es el diseño de Keycloak para OIDC entre sitios. No son cookies de la aplicación. |
| Sec-Fetch-*, Base64, caché, Modern Web Application, etc. | Informativo | — | Sin acción. |

Otra observación del borde: con un `Host` distinto de `localhost`, Caddy responde 200 sin contenido y no reenvía nada a Keycloak ni a la aplicación. **Corregido en A4** (`0e1985e`): ahora responde 421 (`test/deploy/borde.test.ts`, «cualquier otro Host por HTTPS recibe 421 y no llega a Keycloak ni a la aplicación»).

**Estado tras A4 (2026-11-25):** los cuatro avisos asignados a A4 y la observación del `Host` están corregidos en `deploy/Caddyfile` (detalle en `docs/configuracion.md`, «Endurecimiento del borde (Parte 9, A4)»), salvo COOP en `/auth` y COEP, que quedan justificados. Los avisos justificados y el falso positivo no cambian: Keycloak conserva su CSP y sus cookies. Los resultados de la sección 3 son los del análisis original; no se ha repetido el análisis de ZAP después de A4.

## 5. Hueco de cobertura y riesgo residual

**Qué faltó:** en el análisis activo de API, ZAP agotó su reserva de conexiones a mitad de la regla de inyección SQL. Saltó por tiempo siete reglas: SQL (40018), código (90019), comandos (90020), XPath (90021), XXE (90023), SSTI (90035) y SSTI ciega (90036). Seis de ellas no enviaron ninguna petición. Se repitió en dos ejecuciones idénticas.

**Causa:** no identificada. Se descartaron tres hipótesis:

1. **Respuestas SSE retenidas.** Se reescribió el `Content-Type` en ZAP y el resultado no cambió.
2. **Una carga que cuelga al servidor.** 55 cargas de inyección SQL en cada campo JSON-RPC respondieron en menos de 0,1 s.
3. **Fuga de conexiones a la base.** El servidor respondía con normalidad al terminar.

El servidor siguió respondiendo durante y después de los análisis.

**Decisión del responsable (L8):** cerrar A1 con esta cobertura parcial, justificar las inyecciones con las evidencias existentes y registrar el hueco como riesgo residual.

| Tipo de inyección | Por qué no aplica o está cubierta | Evidencia |
|---|---|---|
| SQL | Todas las consultas usan parámetros (`$1`, `$2`…). No hay SQL construido con interpolación en `src/persistence`. | `src/persistence/postgres-task-repository.ts`. La prueba del contrato «guarda literalmente un título y una descripción con inyección SQL, y la tabla sigue intacta» está en `test/persistence/task-repository-contract.ts` y se ejecuta contra memoria y contra PostgreSQL. |
| Entrada inesperada en general | Toda entrada pasa por esquemas Zod estrictos: tipos, longitudes, enumerados, UUID v4 y sin campos extra. | `src/mcp/contracts.ts` (13 `strictObject`) y `test/mcp/contracts.test.ts`. |
| Comandos y código | Ningún camino de petición ejecuta procesos ni evalúa código. El único `spawnSync` es una herramienta de la CI (`src/security/audit-gate-cli.ts`). | Búsqueda de `child_process`, `eval` y `new Function` en `src/`. |
| XPath y XXE | El servidor no procesa XML: no tiene dependencias de XML ni usa ningún analizador. | `package.json` y búsqueda en `src/`. |
| Plantillas (SSTI) | No hay motor de plantillas. El widget escapa todo el texto, y un detector de la CI prohíbe `innerHTML` y `dangerouslySetInnerHTML`. | `src/security/unsafe-html-sinks.ts`. Además, la carga `${7*7}{{7*7}}` se guardó literal en este análisis. |

**Riesgo residual:** una inyección no detectada en un camino que las pruebas no cubran. **Probabilidad:** baja, porque no hay superficie de comandos, XML ni plantillas, y el SQL está parametrizado. **Impacto:** alto. Queda **pendiente de aceptación explícita** en el cierre de la Parte 9 (C3), junto con los demás riesgos residuales.
