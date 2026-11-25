# Prueba de carga y límites de peticiones (Parte 9, A3)

Resultado del paso 4 de la Parte 9: «Prueba de carga sencilla para conocer el límite real del servidor y ajustar la limitación de peticiones» y «4. Prueba de carga sencilla y recomendación de límites de peticiones según los resultados».

**Veredicto:** en el portátil de desarrollo, el servidor atiende sin errores y con p95 por debajo de 15 ms hasta 200 peticiones por segundo. Empieza a degradarse entre 300 y 350 peticiones por segundo, y a 400 supera los 2 s de p95. Lo primero que se satura es el proceso de Node de la aplicación (CPU). Los límites actuales (120 por minuto en el servidor, unas 2 por segundo) quedan unas 100 veces por debajo de esa capacidad. Los cuatro limitadores responden como se espera, salvo una diferencia con lo documentado en el código: las peticiones sin token no gastan el cupo común (sección 4.4). **Recomendación:** mantener los cuatro valores en las Etapas 1 a 3 y subir solo el límite del servidor en la Etapa 4 (sección 5). Esto es una recomendación: los valores por defecto del código no cambian; decide el responsable.

## 1. Entorno y herramienta

| Elemento | Valor |
|---|---|
| Herramienta | k6 2.3.0, imagen oficial `grafana/k6:2.3.0` fijada por digest `sha256:2dd4756ec6e14e62778916e1eb850108e4b499304c02df56760fa0bdb0fba0b8`, aprobada por el responsable. Se ejecuta en Docker, sin estadísticas de uso (`--no-usage-report` y `K6_NO_USAGE_REPORT=true`). No es una dependencia del proyecto. |
| Entorno | Proyecto `mcp-app-pruebas` (`deploy/docker-compose.yml`), con usuarios ficticios (pepe y luis) y el cliente `zap-pruebas` de Keycloak, solo en pruebas (L4). La producción local no se toca. |
| Versiones | Aplicación: imagen `mcp-app:produccion` construida el 25-11-2026 a las 18:03 UTC (Node 26.13.1, mcp-use 2.12.3, pg 8.23.1). PostgreSQL 18, Caddy 2.11.9 y Keycloak 26.8.2, las imágenes fijadas en el repositorio. |
| Máquina | Un portátil con Windows 11 Pro, Docker Desktop 28.2.2, 12 CPU lógicas y 15,5 GiB de memoria para Docker. k6 se ejecuta en la misma máquina. |
| Red y TLS | k6 comparte la red del Caddy de pruebas (`--network container:mcp-app-pruebas-caddy-1`): para k6, `https://localhost` es ese Caddy. TLS se verifica contra la raíz pública de la autoridad local de Caddy (`SSL_CERT_FILE`); la verificación no se desactiva. |
| Credenciales | Solo las contraseñas de pepe y luis entran en el contenedor de k6, como variables de entorno. k6 pide los tokens en `setup()` con el flujo de contraseña y no los muestra. |
| Límites de los contenedores (A4) | app: 512 MiB y 64 procesos; db: 512 MiB y 256; Caddy: 256 MiB y 128; Keycloak: 2 GiB y 512. Sin límite de CPU. |
| Resultados | Fuera del repositorio, en `C:\mcp-app-pruebas\carga\`: resumen de k6 en texto y JSON por ejecución, y muestras de `docker stats` (`stats-fase1*.txt`). |

### Cómo repetirlo (Git Bash, desde la raíz del repositorio)

1. Entorno de pruebas arrancado con `deploy/pruebas/docker-compose.zap.yml` y el cliente creado (`bash scripts/pruebas/crear-cliente-zap.sh`).
2. Capacidad, con los límites subidos (6 min como máximo): `bash scripts/pruebas/carga.sh capacidad`.
3. Límites, con los valores de producción. Hay que recrear antes el contenedor `app` sin el override, porque los contadores están en memoria: `docker compose -p mcp-app-pruebas --env-file /c/mcp-app-pruebas/.env.pruebas -f deploy/docker-compose.yml up -d app`. Después:
   - límites por minuto (unos 15 s): `bash scripts/pruebas/carga.sh limites`;
   - cupo diario (unos 11 min): `bash scripts/pruebas/carga.sh limite-diario`, con el contenedor recreado otra vez.
4. Dejar el entorno como estaba: el mismo `up -d app`, añadiendo `-f deploy/pruebas/docker-compose.zap.yml`.

## 2. Método

**Fase 1, capacidad (`scripts/pruebas/carga/capacidad.js`):**

- Con los límites de la aplicación subidos (`docker-compose.zap.yml`, L5 y L6): se mide el servidor, no el limitador.
- Escalones de llegada constante (`constant-arrival-rate`) de 10, 25, 50, 100, 150, 200, 300, 350 y 400 peticiones por segundo, de 40 s cada uno.
- Mezcla de peticiones:
  - 90 % lecturas `listar_tareas`: el 70 % de pepe, que devuelve 100 tareas (unos 21 KB), y el 30 % de luis, con pocas tareas.
  - 10 % escrituras `crear_tarea` de pepe.
- Criterio de parada: un escalón con más del 5 % de errores o con p95 por encima de 2 s detiene la prueba (`abortOnFail`).
- `docker stats` se muestrea cada 5 o 6 s en paralelo.
- La fase se ejecutó dos veces:
  - Ejecución 1: escalones sin el de 350.
  - Ejecución 2: con la versión final del guion. Añade el escalón de 350 y separa en las comprobaciones las escrituras atendidas de las lecturas correctas.

**Fase 2, límites (`limites.js` y `limite-diario.js`):** con los valores de producción (120, 60, 20 y 200) y el contenedor `app` recién recreado. Un solo usuario virtual hace las peticiones en secuencia para que los recuentos sean exactos. Cada paso tiene su comprobación, y la prueba exige que se cumplan todas (`checks: rate==1`).

## 3. Resultados de la fase 1 (capacidad)

### 3.1 Latencia y errores por escalón (ejecución 2)

| Escalón (pet./s) | Peticiones | Pet./s logradas | Iteraciones descartadas | p50 | p95 | p99 | Máx. | Errores HTTP | 429 | 5xx |
|---|---|---|---|---|---|---|---|---|---|---|
| 10 | 401 | 10 | 0 | 7,0 ms | 25,7 ms | 30,0 ms | 41,7 ms | 0 % | 0 | 0 |
| 25 | 1.001 | 25 | 0 | 6,4 ms | 22,6 ms | 29,6 ms | 38,1 ms | 0 % | 0 | 0 |
| 50 | 2.001 | 50 | 0 | 5,8 ms | 18,6 ms | 23,1 ms | 34,9 ms | 0 % | 0 | 0 |
| 100 | 4.000 | 100 | 0 | 5,2 ms | 10,8 ms | 19,7 ms | 33,0 ms | 0 % | 0 | 0 |
| 150 | 6.000 | 150 | 0 | 4,9 ms | 9,4 ms | 16,4 ms | 35,8 ms | 0 % | 0 | 0 |
| 200 | 8.001 | 200 | 0 | 4,9 ms | 12,1 ms | 19,5 ms | 44,9 ms | 0 % | 0 | 0 |
| 300 | 11.834 | 296 | 167 | 7,1 ms | 282 ms | 1,38 s | 2,0 s | 0 % | 0 | 0 |
| 350 | 13.939 | 348 | 62 | 69 ms | 301 ms | 507 ms | 922 ms | 0 % | 0 | 0 |
| 400 (detenido) | 6.978 | unas 350 | 974 | 1,35 s | **2,3 s** | 3,57 s | 4,04 s | 0 % | 0 | 0 |

- En total: 54.157 peticiones, sin ningún error HTTP. Se cumplieron las 54.154 comprobaciones de contenido (lecturas con tareas y escrituras con resultado JSON-RPC).
- Una iteración descartada es una petición que k6 no pudo lanzar a tiempo porque no le quedaban usuarios virtuales libres: es la señal de que el servidor ya no sigue el ritmo.
- El escalón de 400 se detuvo por superar los 2 s de p95, tras unos 20 s, con unas 350 peticiones por segundo logradas.

**Ejecución 1, para comparar:**

| Escalón | p95 | p99 | Descartadas |
|---|---|---|---|
| 300 | 44 ms | 114 ms | 0 |
| 400 (detenido) | 2,1 s | 2,64 s | 580 |

- En total: 35.620 peticiones, sin errores HTTP.
- En esta ejecución, las escrituras de pepe que llegaron al máximo de 500 tareas por propietario contaron como comprobación fallida, aunque el servidor las atendió con 200. La ejecución 2 ya las cuenta como atendidas.
- La diferencia en el escalón de 300 (p95 de 44 ms frente a 282 ms) muestra que ese escalón está en el borde de la saturación en este portátil.

### 3.2 Uso de recursos por escalón (ejecución 2)

CPU como porcentaje de un núcleo (100 % = un núcleo), media y máximo de las muestras. Memoria: máximo observado.

| Escalón | app CPU | app mem. | db CPU | db mem. | Caddy CPU | Caddy mem. | Keycloak CPU |
|---|---|---|---|---|---|---|---|
| 10 | 9 / 22 % | 82 MiB | 3 / 8 % | 66 MiB | 3 / 9 % | 60 MiB | 0 / 1 % |
| 50 | 30 / 54 % | 112 MiB | 9 / 12 % | 70 MiB | 11 / 18 % | 33 MiB | 0 / 1 % |
| 100 | 42 / 68 % | 90 MiB | 13 / 21 % | 80 MiB | 16 / 23 % | 36 MiB | 1 / 5 % |
| 200 | 80 / 127 % | 95 MiB | 24 / 36 % | 102 MiB | 29 / 41 % | 48 MiB | 1 / 4 % |
| 300 | 120 / 165 % | 100 MiB | 36 / 49 % | 102 MiB | 44 / 91 % | 81 MiB | 1 / 3 % |
| 350 | 144 / 174 % | 101 MiB | 43 / 50 % | 103 MiB | 49 / 57 % | 92 MiB | 1 / 3 % |
| 400 | 161 / 198 % | 168 MiB | 42 / 54 % | 103 MiB | 51 / 72 % | **220 MiB** | 2 / 8 % |

Máximos de procesos: app 18 de 64, db 32 de 256, Caddy 20 de 128, Keycloak 77 de 512.

- Ningún contenedor se reinició ni fue terminado por falta de memoria (`OOMKilled=false`, 0 reinicios).
- No hubo respuestas 5xx: ni en el registro de Caddy ni en el de la aplicación.
- La aplicación solo registró 200 en `/mcp` durante la prueba.

### 3.3 Límite real y qué se satura primero

- **Capacidad sostenida en este portátil:** unas 200 peticiones por segundo con margen (p95 ≤ 15 ms), unas 12.000 por minuto. El techo práctico está entre 300 y 350 por segundo. Por encima, la latencia crece en segundos, sin errores: las peticiones esperan, no fallan.
- **Lo primero que se satura es la aplicación:**
  - Node atiende las peticiones en un solo hilo principal. A partir de unas 150 peticiones por segundo su CPU pasa del 100 % de un núcleo; lo que excede ese 100 % lo ponen la recolección de memoria y los hilos auxiliares.
  - La latencia se dispara cuando ese hilo está ocupado todo el tiempo.
  - La base de datos no pasa del 54 % de un núcleo.
  - Keycloak no interviene después de `setup()`: la aplicación verifica los tokens con las claves públicas en caché.
- **Memoria:**
  - La aplicación no pasa de 168 MiB de sus 512 MiB.
  - El contenedor que más se acerca a su límite es **Caddy: 220 MiB de 256 MiB (86 %)** en el escalón de 400, con más de 1.000 conexiones abiertas a la vez. Con un uso real no se llega a esa situación. Aun así, si algún día se esperan picos de esa magnitud, conviene revisar ese límite antes de que Caddy sea el primero en caer.
- **Escrituras:** las altas de un mismo propietario se serializan con un bloqueo por propietario (C12), así que una sola persona no puede generar escrituras en paralelo más rápido que la base de datos.
  - pepe llegó al máximo de 500 tareas durante la ejecución 1. Desde entonces, sus altas recorren el limitador, la transacción, el bloqueo y el recuento, pero terminan en «limite_alcanzado» sin insertar.
  - Por eso la fase 1 mide sobre todo el camino de lectura y ese recorrido de escritura sin la inserción final.

## 4. Resultados de la fase 2 (límites de producción)

Dos ejecuciones con el contenedor `app` recién recreado:

- **Ejecución A:** guion combinado, unos 10 min. Pasos 1 a 3 por minuto y paso 4, el cupo diario.
- **Ejecución B:** con los guiones finales. Repite los pasos por minuto con el paso 3 corregido (sección 4.4); en 15 s, a unas 119 peticiones por segundo.

El paso 4 de la ejecución A se trasladó después, sin cambiar su lógica, a `limite-diario.js`. Ese guion cuenta desde cero: 10 ventanas de 20 escrituras en lugar de 20 + 9 × 20. No se ha vuelto a ejecutar por separado, para no alargar la prueba otros 11 minutos.

| Límite | Prueba | Resultado esperado | Resultado observado | Ejecución |
|---|---|---|---|---|
| Escrituras por minuto (20) | pepe crea 25 tareas seguidas | 20 con 200 y 5 con 429 con `Retry-After` | 20 × 200 y 5 × 429 con `Retry-After` > 0 | A y B ✓ |
| Por persona (60/min) | pepe lista hasta su cupo, intercalado con luis | Las peticiones 26 a 60 de pepe con 200 y desde la 61 con 429 | 35 × 200 y 5 × 429 | A y B ✓ |
| Aislamiento entre personas | luis lista después de cada intento de pepe | Las 40 con 200 mientras pepe recibe 429 | 40 × 200 | A y B ✓ |
| Escrituras al día (200) | pepe completa 200 escrituras en ventanas de un minuto; la siguiente, con el cupo por minuto libre | 200 atendidas y la 201 con 429 | 180 + 20 atendidas y la 201 con 429 | A ✓ |
| Servidor (120/min) | Ver sección 4.4 | — | No alcanzable con dos usuarios | — |

Recuento del registro de la aplicación en la ejecución A:

- `crear_tarea`: 200 con 200 y 6 con 429 (5 por minuto y 1 por día).
- `listar_tareas`: 76 con 200, 5 con 429 y 21 con 401.

### 4.1 Lo que no se pudo confirmar con el registro

- La imagen de la aplicación del entorno de pruebas se construyó a las 19:03, hora local (18:03 UTC). Los cambios de B1 en `src/http/rate-limit.ts` son posteriores: el fichero es de las 19:20, hora local.
- Por eso el contenedor no escribe el evento interno `limite_superado`, y el límite concreto de cada 429 se deduce del orden de los limitadores y de los recuentos, no del registro.
- Antes de la prueba controlada de alertas de B1, hay que reconstruir la imagen de pruebas (`up -d --build`).

### 4.2 Contadores en memoria

- Recrear el contenedor pone a cero todos los contadores, también el diario. La prueba lo aprovecha.
- En la operación real, cada reinicio de la aplicación devuelve a cada persona su cupo diario completo. Es un riesgo conocido de la Etapa 1, ya documentado en `src/http/rate-limit.ts`.

### 4.3 Las respuestas 429

- Llevan un mensaje genérico en forma JSON-RPC y la cabecera `Retry-After`.
- No revelan qué límite saltó ni datos de la persona.

### 4.4 Diferencia con lo documentado: las peticiones sin token no gastan el cupo común

- **Qué se esperaba.** El comentario de `src/http/rate-limit.ts` dice que el límite general sí cuenta las peticiones sin identidad verificable. Lo registra como riesgo residual: un cliente sin token podría agotar el cupo común. La ejecución A lo comprobaba así: tras 100 peticiones autenticadas, otras 20 sin token deberían agotar los 120 del servidor, y la 21.ª y la siguiente de luis deberían recibir 429.
- **Qué se observó.** Las 21 peticiones sin token recibieron 401 y luis siguió recibiendo 200: esas peticiones no gastaron el cupo común.
- **Qué falta.** No se ha investigado por qué ocurre en mcp-use 2.12.3. La ejecución B ya comprueba el comportamiento observado.
- **Propuesta para el responsable:** revisar el comentario y el riesgo residual de `src/http/rate-limit.ts`. Si mejora, conviene fijarlo con una prueba de integración, para enterarse si una actualización de mcp-use lo cambia.

Como consecuencia, **con dos usuarios ficticios el límite del servidor no se alcanza**:

- Cada persona se queda en 60 por minuto, y 60 + 60 = 120.
- El límite por persona se comprueba antes que el general, y lo que rechaza no gasta cupo común.
- Este límite solo actúa a partir de tres personas activas a la vez. Su comportamiento lo cubren las pruebas unitarias (`test/http/rate-limit.test.ts`), no esta prueba.

## 5. Recomendación de límites

Criterios:

- **Margen frente a la capacidad medida.** Los límites existen para cortar abusos y bucles de un modelo, no para proteger la capacidad: 120 por minuto son unas 2 peticiones por segundo, frente a unas 200 sostenidas.
- **Despliegue actual.** Un portátil con un solo usuario real en las Etapas 1 a 3.
- **Etapa 4.** Varios roles (técnicos, responsables, Administración y Dirección) usando el gestor a la vez.

| Límite | Valor actual | Recomendación | Motivo |
|---|---|---|---|
| `PERSON_RATE_LIMIT_PER_MINUTE` | 60 | **Mantener 60** | Una petición por segundo por persona sostenida un minuto. Ni el uso desde Claude (unas pocas llamadas por mensaje) ni el widget se acercan. Es el límite que de verdad actúa y protege a los demás de una persona o de un bucle del modelo: queda unas 200 veces por debajo de la capacidad. |
| `RATE_LIMIT_PER_MINUTE` | 120 | **Mantener 120 en las Etapas 1 a 3; en la Etapa 4, unos 60 × el número de personas activas a la vez, con un tope orientativo de 600 (10 por segundo)** | Con dos personas es igual a 2 × 60 y no llega a actuar (sección 4.4). Con tres o más personas activas, 120 haría que el uso legítimo de unas bloquease a otras antes de acercarse a la capacidad. 600 por minuto sigue siendo el 5 % de la capacidad sostenida medida aquí. Antes de fijarlo, conviene repetir la prueba en el servidor donde se despliegue la Etapa 4. |
| `WRITE_LIMIT_PER_MINUTE` | 20 | **Mantener 20** | Una persona no crea ni edita 20 tareas en un minuto a mano. Un bucle del modelo se detiene en el primer minuto. La serialización por propietario ya acota el efecto en la base de datos. |
| `WRITE_LIMIT_PER_DAY` | 200 | **Mantener 200 y revisarlo en la Etapa 4** | Con el máximo de 500 tareas por propietario, 200 altas al día cubren de sobra el uso real. Pero en la Etapa 4 iniciar y parar cronómetros y registrar horas también son escrituras. Conviene revisar el valor con el uso real, contando los eventos `limite_superado` de tipo `escrituras_dia` (B1), una vez reconstruida la imagen. |

Otras observaciones para el responsable:

- **Caddy y la memoria.** Caddy es el contenedor más cerca de su límite de memoria en sobrecarga (sección 3.3).
- **Contadores en memoria.** Los contadores se reinician con el contenedor (sección 4.2).
- **Efecto secundario de la prueba en Keycloak.** El contenedor de Keycloak se recreó al ejecutar `up -d app` sin el override: Docker Compose aplicó a la dependencia la configuración actual de `deploy/docker-compose.yml`. Los datos se conservan: los tokens de la ejecución B se obtuvieron después sin problema.

## 6. Limitaciones

- **Una sola máquina.** k6, Caddy, la aplicación, PostgreSQL y Keycloak comparten el mismo portátil y Docker Desktop (WSL 2). k6 resta CPU al servidor, y las cifras no son trasladables a otro equipo: sirven como orden de magnitud.
- **Datos sintéticos.** Dos usuarios ficticios. Las lecturas de pepe devuelven siempre la página máxima de 100 tareas, el caso más costoso de `listar_tareas`. No se probaron `completar_tarea`, `editar_tarea` ni `borrar_tarea`, ni consultas con filtros.
- **Escrituras.** Desde que pepe llegó al máximo de 500 tareas, sus altas no insertan (sección 3.3).
- **Peticiones sin estado.** Cada petición es independiente: no hay sesiones MCP ni SSE de larga duración. Un cliente real como Claude puede abrir conexiones distintas.
- **Escalones cortos.** De 40 s, sin carga sostenida durante horas: no se midieron fugas de memoria ni el crecimiento de la base de datos.
- **Muestreo de recursos.** Cada 5 o 6 s y alineado con los escalones de forma aproximada.
- **Límite del servidor.** No se alcanzó con dos usuarios (sección 4.4).
- **Cupo diario.** Comprobado con el guion combinado de la ejecución A, no con `limite-diario.js` por separado (sección 4).
