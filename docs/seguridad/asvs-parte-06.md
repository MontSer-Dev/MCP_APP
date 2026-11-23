# Lista ASVS nivel 1 de la Parte 6

**Origen (Plan V5, Parte 6, criterio de aceptación):** «Has revisado el código con la lista de comprobación de ASVS nivel 1 para configuración, errores y registros.»

**Versión:** OWASP ASVS 4.0.3. Los identificadores y el nivel se comprobaron el 2026-11-23 en las fuentes oficiales de la etiqueta `v4.0.3`: capítulos V7, V11, V12 y V14 en `github.com/OWASP/ASVS`. Las descripciones son paráfrasis, no el texto literal.

**Alcance:** todos los requisitos de nivel 1 de V7 (errores y registros) y de V14 (configuración). Además, los de V11.1 y V12.1 que tocan los límites de esta parte.

**Estados:**
- **Cumple:** hay evidencia en el repositorio.
- **Parcial:** cumple en parte y se dice qué falta.
- **Pendiente (Parte N):** se resuelve en esa parte.
- **No aplica:** se explica por qué.

## V7. Errores y registros

| ID | Requisito (paráfrasis) | Estado | Evidencia |
|---|---|---|---|
| 7.1.1 | No registrar credenciales ni datos de pago; los tokens de sesión, solo con un hash irreversible | Cumple | El registro interno (`src/observability/internal-log.ts`) guarda el tipo de error y los marcos de la traza, nunca el mensaje original ni los argumentos (`test/mcp/tool-errors.test.ts`, C8). La tabla `app.audit_events` no tiene columnas para tokens (migración 003). En la Etapa 1 no hay tokens; los de la Parte 7 se revisarán allí (AUTH-007). |
| 7.1.2 | No registrar otros datos sensibles según la ley de privacidad o la política de seguridad | Cumple | La auditoría guarda el identificador interno, nunca un nombre, y no guarda títulos, descripciones ni argumentos (`test/mcp/write-audit.test.ts`: «ninguna entrada guarda el título ni la descripción»). El fallo de auditoría se registra sin el mensaje del fallo. |
| 7.4.1 | Mensaje genérico ante un error inesperado o sensible, con un identificador para soporte | Cumple | «Ha ocurrido un error. Inténtalo de nuevo más tarde. Referencia: \<UUID\>.» en las cinco herramientas, con la misma referencia en el registro interno (C8; aviso A2 de la PR B para `listar_tareas`). Los rechazos HTTP propios (403, 413, 429) son genéricos y en forma JSON-RPC. |

## V14. Configuración

| ID | Requisito (paráfrasis) | Estado | Evidencia |
|---|---|---|---|
| 14.2.1 | Componentes al día, comprobados en la construcción | Cumple | `npm audit`: 0 vulnerabilidades. La CI bloquea los avisos altos y críticos (`docs/seguridad/excepciones-auditoria.md`, Parte 0). Versiones exactas. |
| 14.2.2 | Quitar funciones, documentación, ejemplos y configuraciones innecesarias | Cumple | El arranque de producción no monta el Inspector (C10). No hay rutas de ejemplo; mcp-use solo monta el endpoint MCP y el favicon (verificador de la PR A). |
| 14.2.3 | Integridad de subrecursos (SRI) para JS, CSS o fuentes externas | No aplica | El widget no carga recursos externos: CSP sin dominios externos (Parte 4, `LIST_VIEW_CSP`). |
| 14.3.2 | Modos de depuración desactivados en producción | Cumple | `test/http/inspector-production.test.ts`. Comprobación real con `npm start`: `/mcp/inspector` 404. Control negativo con `--with-inspector`: 200. |
| 14.3.3 | Las respuestas no revelan versiones de los componentes | Cumple | Sin cabeceras `Server` ni `X-Powered-By` (`test/http/cors-cache.test.ts`). |
| 14.4.1 | Content-Type en cada respuesta, con juego de caracteres seguro | Parcial | Las respuestas del servidor son JSON (`application/json`, UTF-8 por definición, RFC 8259) o el flujo de eventos de mcp-use. La cabecera de las vistas HTML y de los recursos estáticos se revisa con el despliegue (Parte 8). |
| 14.4.2 | Las respuestas de la API llevan `Content-Disposition: attachment` con nombre de fichero | Parcial (Parte 8) | Las respuestas JSON propias llevan `attachment; filename="api.json"`; el streaming y los recursos del widget no (`test/http/deploy-headers.test.ts`, B2). Las respuestas que mcp-use genera antes de cualquier middleware (401, metadatos) no la llevan (aviso A1 de la PR A). |
| 14.4.3 | Cabecera Content-Security-Policy | Parcial (Parte 8) | Las respuestas propias llevan `default-src 'none'; frame-ancestors 'none'` (B2). El widget declara su CSP sin dominios externos (Parte 4, H7), y en producción sin `'unsafe-eval'` ni el WebSocket de desarrollo, que solo añade `mcp-use dev` (B2). Misma excepción que 14.4.2 para las respuestas previas de mcp-use. |
| 14.4.4 | `X-Content-Type-Options: nosniff` en todas las respuestas | Parcial | En todas las respuestas propias (`src/http/cache-headers.ts`, C11). Los 403 que mcp-use genera antes de cualquier middleware no la llevan (aviso A1 de la PR A). |
| 14.4.5 | Strict-Transport-Security en todas las respuestas | Pendiente (Parte 9) | En local no hay TLS. Se aplica en el borde con HTTPS. |
| 14.4.6 | Referrer-Policy adecuada | Parcial | `Referrer-Policy: no-referrer` en las respuestas propias (C11); misma excepción que 14.4.4. |
| 14.4.7 | Contenido no incrustable por terceros salvo permiso (`frame-ancestors` o `X-Frame-Options`) | Cumple (Parte 8) | El servidor no sirve páginas HTML: el HTML del widget viaja dentro del protocolo MCP y lo pinta el host en su propio iframe (comprobado con la imagen: `/` da 404). Además, las respuestas propias llevan `frame-ancestors 'none'` (B2). |
| 14.5.1 | Solo los métodos HTTP en uso; registrar o avisar de los demás | Parcial | En `/mcp`, PUT y PATCH reciben 405, y DELETE, GET y HEAD reciben 204 vacío, sin ejecutar herramientas (verificadores de las PR B y C; igual que antes de esta parte). No se registran ni se avisa de los métodos no usados. |
| 14.5.2 | El Origin no se usa para autenticar ni autorizar | Cumple | Origin solo decide si se acepta la petición (`src/http/origin-guard.ts`). La identidad sale del contexto del servidor (`currentSubject`) y la autorización, de la política central. |
| 14.5.3 | CORS con lista estricta y sin el origen «null» | Cumple | `cors.origin` es la lista exacta de `ALLOWED_ORIGINS`, que rechaza «null» al validar la configuración (`test/config/server-config.test.ts`). `Origin: null` recibe 403 (`test/http/origin-guard.test.ts`). |

## V11.1 y V12.1. Límites (relacionados)

| ID | Requisito (paráfrasis) | Estado | Evidencia |
|---|---|---|---|
| 11.1.3 | Límites por usuario en acciones de negocio | Cumple | 20 escrituras por minuto y 200 al día por persona (AM-14; `test/http/rate-limit.test.ts`). |
| 11.1.4 | Controles contra la automatización (llamadas excesivas, exfiltración masiva) | Parcial | Cupo común de 120 peticiones por minuto. No hay cupo por cliente, porque mcp-use no entrega su dirección (L12). Faltan el cupo por persona para todo (Parte 7) y la limitación en el borde (Parte 9). El tope de 100 tareas por respuesta es de la Parte 4 (MCP-003). |
| 12.1.1 | No aceptar ficheros grandes que llenen el almacenamiento o provoquen denegación de servicio | Parcial | Cuerpo máximo de 64 KB, con 413 (`test/http/body-limit.test.ts`). Por un socket real, mcp-use guarda el cuerpo completo antes de los middlewares: la memoria por conexión se limita en el borde (Parte 9; aviso A1 de la PR B). |

## Resumen

- **Cumple:** 7.1.1, 7.1.2, 7.4.1, 14.2.1, 14.2.2, 14.3.2, 14.3.3, 14.5.2, 14.5.3, 11.1.3.
- **Parcial:** 14.4.1, 14.4.3, 14.4.4, 14.4.6, 14.5.1, 11.1.4, 12.1.1.
- **Pendiente:** 14.4.5 (Parte 9). La Parte 8 pasó 14.4.2 a parcial y 14.4.7 a cumplido (B2).
- **No aplica:** 14.2.3.
