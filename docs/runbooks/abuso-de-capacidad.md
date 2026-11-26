# Runbook: abuso de capacidad

Refuerzo V3 del plan: «procedimiento de incidentes para [...] abuso de capacidad». Gravedad orientativa: G3; G2 si el servicio queda degradado para las demás personas. Decide: el responsable del proyecto. Convenciones de los comandos (`dc`, «bloque kcadm», consultas): [README](README.md).

## Alcance

- Exceso de peticiones o de escrituras de una persona o de un cliente automatizado (un bucle del modelo, un script).
- Agotamiento de recursos (CPU, memoria, conexiones de la base).
- Intentos de adivinar contraseñas en Keycloak.
- Un análisis activo (ZAP, prueba de carga) lanzado por error contra la producción local en lugar del entorno de pruebas.

## Controles que existen hoy

Fuente: `src/http/rate-limit.ts`, `docs/configuracion.md`, `deploy/keycloak/realm-mcp-app.json`.

| Control | Valor por defecto | Variable |
|---|---|---|
| Peticiones por minuto en todo el servidor | 120 | `RATE_LIMIT_PER_MINUTE` |
| Peticiones por minuto por persona | 60 | `PERSON_RATE_LIMIT_PER_MINUTE` |
| Escrituras por minuto por persona | 20 | `WRITE_LIMIT_PER_MINUTE` |
| Escrituras al día por persona | 200 | `WRITE_LIMIT_PER_DAY` |
| Tamaño máximo del cuerpo | 65536 bytes | `MAX_BODY_BYTES` |

- Al superarlos: 429 con mensaje genérico y `Retry-After`. La persona sale del token verificado, nunca de los argumentos.
- Los contadores están **en memoria**: reiniciar la aplicación los pone a cero.
- El límite general no distingue clientes (la aplicación no ve la dirección de origen): un cliente abusivo puede agotar el cupo común. Lo reduce el límite por persona.
- Keycloak: protección contra fuerza bruta activada (`bruteForceProtected`).
- Solo Caddy publica puertos, y solo en `127.0.0.1`: hoy el tráfico solo puede venir del propio equipo.

## Síntomas y detección

- Las personas reciben «Demasiadas solicitudes. Inténtalo de nuevo más tarde.» sin haber hecho nada raro.
- Consumo alto de los contenedores:
  ```
  docker stats --no-stream
  ```
- Volumen de escrituras por alias en la última hora (la auditoría registra las llamadas a herramientas de escritura, también las rechazadas por reglas del dominio; las cortadas con 429 no llegan a la herramienta y no aparecen):
  ```
  dc exec -T db bash -c 'PGPASSWORD=$POSTGRES_PASSWORD psql -U postgres --dbname=mcp_app' <<'SQL'
  SELECT u.alias, e.result, count(*)
  FROM app.audit_events e LEFT JOIN app.users u ON u.tecnico_id = e.subject
  WHERE e.occurred_at > now() - interval '1 hour'
  GROUP BY 1, 2 ORDER BY 3 DESC;
  SQL
  ```
- **Pendiente (B1):** la aplicación no registra las respuestas 429 y Caddy no tiene registro de accesos; las alertas de picos de 429 y 5xx llegan con B1. Hasta entonces, la detección es manual.

## Impacto

Servicio degradado o no disponible para las demás personas; escrituras masivas sobre las tareas de la persona que abusa (no sobre las de otras).

## Contención

1. **Una persona identificada** (por su alias en la consulta anterior): cerrar sus sesiones y, si hace falta, desactivarla, con los pasos 1 y 2 de «Contención» de [Token comprometido](token-comprometido.md). Su token actual vale como mucho 5 minutos más, y mientras tanto la limitan los cupos por persona.
2. **Un cliente local sin identificar** (el tráfico solo puede venir del propio equipo): localizar y parar el proceso en Windows (Administrador de tareas). Si es un análisis lanzado por error, pararlo y comprobar que apuntaba a la producción local y no a `mcp-app-pruebas`.
3. **Servicio colapsado:** parar la entrada (`dc stop caddy`) y, si hace falta, reiniciar la aplicación (`dc restart app`; pone los contadores a cero).
4. **Bajar los límites:** las variables no están fijadas en `deploy/docker-compose.yml` (se usan los valores por defecto). Añadirlas es un cambio de la configuración de despliegue: requiere la aprobación del responsable y queda en el registro. Tras cambiarlas, `dc up -d app`.

## Erradicación

- Si el origen es un bucle del modelo: revisar la conversación y las herramientas llamadas; si el servidor favorece el bucle (por ejemplo, una respuesta que invita a reintentar), corregirlo con TDD.
- Si es un script o un análisis: retirarlo; los análisis activos solo contra el entorno de pruebas (`deploy/pruebas/docker-compose.zap.yml`, que es el único que sube los límites).
- Si la persona escribió en masa sobre sus tareas: revisar el daño con la auditoría y, si hace falta, [Pérdida de datos](perdida-de-datos.md).

## Recuperación

1. `dc start caddy` si se paró, y `dc ps` con todo `healthy`.
2. Reactivar a la persona cuando proceda (paso 1 de «Recuperación» de [Token comprometido](token-comprometido.md)).

## Verificación

- Una persona de prueba lista y crea tareas sin recibir 429.
- `docker stats --no-stream` vuelve a valores normales.
- La consulta de escrituras por alias ya no muestra el pico.

## Comunicación y registro

- Registro en el `## Log` de la parte (formato en el [README](README.md)): alias, periodo, volumen y medidas, sin datos personales.
- Avisar a las personas afectadas por la degradación.

## Lecciones

- Ajustar los límites con los resultados de la prueba de carga (A3).
- Aportar el caso a las alertas de B1.

## Pendiente

- **A3 de la Parte 9:** prueba de carga para conocer el límite real y ajustar los cupos.
- **A4 de la Parte 9:** límites de memoria y de cliente en el borde (Caddy).
- **B1 de la Parte 9:** registro y alertas de 429, 5xx y fallos de autenticación.
- **Sin tarea asignada:** los contadores en memoria se pierden al reiniciar.

## Ensayo

No ensayado todavía.
