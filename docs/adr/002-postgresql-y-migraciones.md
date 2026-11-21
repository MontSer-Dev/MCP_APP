# ADR-002: Cliente de PostgreSQL y herramienta de migraciones

- **Estado:** Aceptado el 2026-11-21 por el responsable del proyecto («Sí, apruebo los tres ADR»).
- **Fecha:** 2026-11-21.
- **Origen (Plan V5, Parte 2):** «Escribir los ADR de las decisiones abiertas: cliente de PostgreSQL y herramienta de migraciones». Prompt: «compara al menos dos alternativas con ventajas, inconvenientes e implicaciones de seguridad».

## Contexto

La base de datos es PostgreSQL en todos los entornos (D6). Ya existen los roles de la Parte 0: el rol de la aplicación no puede leer el almacén de identidad.

Requisitos que debe cumplir la elección:

- **Consultas parametrizadas siempre**: CLAUDE.md y AM-04 (Parte 3, prueba 7: un título con inyección SQL se guarda literalmente).
- **Filtro por propietario dentro de la consulta**: LC4 y AM-03.
- **Un repositorio en memoria y otro en PostgreSQL** que pasen las mismas pruebas (Parte 3, prueba 8).
- **Migraciones versionadas y revisables** en la carpeta `migrations/` (T5).
- **Pocas dependencias**, con versión exacta y revisadas como suministro (CLAUDE.md).

Datos del registro de npm a 2026-11-21:

| Paquete | Versión | Licencia | Dependencias |
| ------- | ------- | -------- | ------------ |
| `pg` (node-postgres) | 8.23.1 | MIT | 6 |
| `postgres` (postgres.js) | 4.1.1 | Unlicense | 0 |
| `kysely` | 0.29.9 | MIT | 0 (necesita un controlador, normalmente `pg`) |
| `drizzle-orm` | 0.45.4 | Apache-2.0 | 0 (necesita un controlador) |
| `drizzle-kit` | 0.31.11 | MIT | 4 |
| `node-pg-migrate` | 9.0.0 | MIT | 3 (usa `pg`) |

## Alternativas

| Alternativa | Ventajas | Inconvenientes | Seguridad |
| ----------- | -------- | -------------- | --------- |
| **A. `pg` + `node-pg-migrate`, migraciones en SQL** | Cliente maduro (versión 8) y el más usado. El SQL se ve tal cual: se aprende qué es una consulta parametrizada (`$1`, `$2`). Las migraciones son ficheros SQL legibles en la revisión de la PR | Sin tipos en las consultas: un error de columna aparece al ejecutar, no al compilar (lo cubren las pruebas). Algo más de código repetido en los repositorios | Parametrización explícita con `query(texto, valores)`. **Riesgo:** concatenar una cadena por descuido; se mitiga con una regla de Semgrep o una prueba que prohíba plantillas con variables dentro del texto SQL |
| **B. `kysely` + `pg`, migrador incluido en Kysely** | Constructor de consultas con tipos: los errores de columna fallan al compilar. Parametriza automáticamente. Trae su propio migrador, sin otra dependencia | Versión 0.x (antes de 1.0): puede cambiar su API. Migraciones en TypeScript, menos directas de revisar que SQL. Una capa más que aprender | Parametriza por defecto; `sql.raw` y `sql.lit` saltan la protección y habría que prohibirlos |
| **C. `drizzle-orm` + `drizzle-kit`** | ORM con el esquema en TypeScript; genera las migraciones solas | Versión 0.x; más «magia»: el SQL que se ejecuta no se ve; las migraciones generadas hay que revisarlas igual | Parametriza por defecto; la generación automática puede crear cambios de esquema no intencionados si no se revisan |
| **D. `postgres` (postgres.js) + migraciones propias** | Cero dependencias; plantillas `sql\`...\`` que parametrizan solas | Licencia Unlicense (dominio público, poco habitual); hay que escribir el ejecutor de migraciones | Parametriza por defecto; `sql.unsafe` salta la protección. Un ejecutor propio es código más que mantener y probar |

## Decisión propuesta

**Alternativa A: `pg` como cliente y `node-pg-migrate` con migraciones en SQL.**

Motivos:

1. **Madurez:** las dos son estables (versiones 8 y 9). B y C siguen en 0.x.
2. **Aprendizaje y revisión:** el plan pide entender las consultas parametrizadas, y con `pg` se ven. Las migraciones en SQL se leen en el diff de la PR sin interpretar código.
3. **Seguridad verificable:** el único riesgo propio, concatenar texto en una consulta, se cierra con una comprobación automática en la Parte 3, igual que el barrido de datos sintéticos.

## Consecuencias

- **Parte 3:** instalar `pg`, `@types/pg` y `node-pg-migrate` con versión exacta, **con permiso explícito del responsable** en ese momento (CLAUDE.md), revisados como suministro de software (licencia, dependencias, auditoría).
- **Repositorios:** el repositorio PostgreSQL usa solo `query(texto, valores)`. Una prueba o regla de Semgrep falla si una consulta interpola variables en el texto SQL.
- **Migraciones:** en `migrations/`, en SQL. Las aplica el rol con permisos de esquema, nunca el rol de la aplicación.
- **Rol de la aplicación:** solo `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre sus tablas (AM-19).
- **Si más adelante pesa la falta de tipos**, se puede añadir Kysely sobre el mismo `pg` sin cambiar de controlador.
