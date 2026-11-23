# Configuración del servidor

Todas las variables de entorno que lee el servidor. Se validan con Zod al arrancar (salvo `LOCAL_DEMO_DATA`, que solo se activa con el valor exacto `true`): un valor no válido detiene el servidor, y el mensaje nombra la variable sin repetir su valor («El servidor no está configurado: NOMBRE.»).

Los secretos (contraseñas) llegan por variables de entorno, nunca en el código ni en la imagen. Valores de ejemplo, siempre sintéticos.

## Servidor HTTP (Parte 6)

| Variable | Qué es | Por defecto |
|---|---|---|
| `HOST` | Dirección en la que escucha | Ver `src/config/server-config.ts` |
| `PORT` | Puerto | Ver `src/config/server-config.ts` |
| `ALLOWED_ORIGINS` | Orígenes admitidos en la cabecera `Origin` | Ver `src/config/server-config.ts` |
| `ALLOWED_HOSTS` | Valores admitidos en la cabecera `Host` | Ver `src/config/server-config.ts` |
| `MAX_BODY_BYTES` | Tamaño máximo del cuerpo de una petición | Ver `src/config/server-config.ts` |
| `RATE_LIMIT_PER_MINUTE` | Peticiones por minuto en todo el servidor | 120 |
| `PERSON_RATE_LIMIT_PER_MINUTE` | Peticiones por minuto por persona (Parte 7) | 60 |
| `WRITE_LIMIT_PER_MINUTE` | Escrituras por minuto por persona | 20 |
| `WRITE_LIMIT_PER_DAY` | Escrituras al día por persona | 200 |

## Autenticación (Parte 7)

Obligatorias, sin valor por defecto.

| Variable | Qué es |
|---|---|
| `OAUTH_ISSUER` | Emisor de los tokens (el `iss`) |
| `OAUTH_JWKS_URL` | URL de las claves públicas del emisor |
| `MCP_RESOURCE_URL` | URL de este servidor como recurso protegido (el `aud`) |
| `MCP_USE_OAUTH_DEBUG` | Solo se admite ausente o vacía: esa depuración vuelca el contenido de los tokens |

## Persistencia (Parte 8, A1 y A3)

`PERSISTENCE` es obligatoria, sin valor por defecto (decisión L3 de la Parte 8):

- `postgres`: el servidor real.
- `memory`: solo pruebas y demostraciones. Los datos se pierden al parar.

Con `postgres` son obligatorias también estas, sin valor por defecto:

| Variable | Qué es |
|---|---|
| `DB_HOST` | Máquina de PostgreSQL |
| `DB_PORT` | Puerto de PostgreSQL |
| `DB_NAME` | Base de datos |
| `APP_DB_USER`, `APP_DB_PASSWORD` | Rol de la aplicación: lee, inserta y actualiza tareas y auditoría; no borra ni vacía tablas, no purga la auditoría y no escribe en la tabla de control de migraciones (A4, migraciones 004 y 005) |
| `IDENTITY_DB_USER`, `IDENTITY_DB_PASSWORD` | Rol de identidad: la tabla de correspondencias, que el rol de la aplicación no puede leer (D6). Tiene que ser un usuario distinto |

`LOCAL_DEMO_DATA=true` (tareas de ejemplo para cada persona nueva) solo se admite con `memory`: con `postgres` el servidor no arranca, para no sembrar tareas ficticias en una base real.

## Migraciones (Parte 8, A2)

Las migraciones no las aplica el servidor. Se aplican antes, con un paso aparte:

```
npm run migrate
```

Usa `DB_HOST`, `DB_PORT` y `DB_NAME` y estos dos roles, que tienen que ser usuarios distintos:

| Variable | Qué es |
|---|---|
| `MIGRATOR_DB_USER`, `MIGRATOR_DB_PASSWORD` | Rol de migraciones: dueño del esquema `app` |
| `IDENTITY_DB_USER`, `IDENTITY_DB_PASSWORD` | Rol de identidad: dueño del esquema `identity` |

Nunca usa el rol de la aplicación. Muestra qué ficheros aplicó; si falla, da un mensaje genérico con, como mucho, el código de error de PostgreSQL.
