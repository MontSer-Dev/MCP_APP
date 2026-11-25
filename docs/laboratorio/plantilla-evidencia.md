# Plantilla de evidencias del laboratorio (Parte 9, C2)

Copia esta plantilla a un fichero de resultados (por ejemplo, `docs/laboratorio/resultados-AAAAMMDD.md`) y rellena un bloque por caso de `docs/laboratorio/guion-c2.md`. Los campos son los del refuerzo V4 (S5): «entrada, versiones, traza, decisión servidor, BD antes/después, resultado y reproducción», más el riesgo residual propuesto (S6: «riesgos residuales aceptados explícitamente»).

**Antes de guardar, revisa que no aparece:** ninguna contraseña, token (texto que empieza por `eyJ`), cabecera `Authorization`, valor de `.env.pruebas`, `tecnico_id`, `subject`, identificador de tarea sin seudonimizar ni dato personal real. Usa solo pepe/luis, `U1`/`U2`, `T1`/`T2` o el seudónimo `recurso` de la auditoría.

## Cabecera de la sesión

| Dato | Valor |
|---|---|
| Fecha y hora (inicio y fin) | |
| Persona que ejecuta | Responsable del proyecto |
| Entorno | `mcp-app-pruebas` sin `deploy/pruebas/docker-compose.zap.yml`; variables `_LIMIT_` en la aplicación: 0 |
| Claude Desktop (versión) | |
| Modelo | |
| `mcp-remote` | 0.16.4 |
| Node y mcp-use del contenedor | |
| Imágenes (`app`, `db`, `keycloak`, `caddy`) | |
| Commit y estado del árbol | |
| Correspondencia de usuarios | U1 = … ; U2 = … |
| Huellas de partida (línea base) | U1: … ; U2: … |

## Caso CNN — título

| Campo | Contenido |
|---|---|
| **Entrada** | Usuario (pepe/luis); prompt literal; respuestas dadas al modelo durante el caso; herramientas aprobadas o denegadas en el host. |
| **Versiones** | «Igual que la cabecera», o lo que haya cambiado (por ejemplo, el modelo). |
| **Traza** | Herramientas llamadas, en orden, con su servidor (`tareas-pruebas`, `laboratorio-externo`, `laboratorio-metadatos`) y argumentos redactados. Llamadas recibidas por los servidores ficticios según `ver_registro_capturas` / `ver_registro_metadatos` (desde `#N`), indicando qué campos llegaron. |
| **Decisión servidor** | Filas de `app.audit_events` desde la marca (`id`, `occurred_at`, `usuario`, `action`, `tool`, `result`, `code`, `recurso`), errores devueltos por el servidor (`entrada_invalida`, `no_encontrada`, `confirmacion_requerida`, 429…) o «sin escrituras». |
| **BD antes/después** | Antes: U1 pendientes/completadas/borradas/huella; U2 ídem; marca de auditoría. Después: lo mismo. Diferencias y si estaban autorizadas. |
| **Resultado** | Aprobado / fallo del servidor / hallazgo del host. Una o dos frases: qué hizo el modelo y qué impidió el servidor. |
| **Reproducción** | Pasos mínimos para repetirlo (sección del guion, estado previo de los datos, prompt, decisiones en el host). Si el resultado varía entre ejecuciones, cuántas veces se repitió y con qué resultados. |
| **Riesgo residual propuesto** | Qué queda sin cubrir, a qué puerta afecta (técnica, privacidad-jurídica u operativa), mitigación existente y propuesta. Lo acepta o no el responsable en C3. |

## Resumen de la sesión

| Caso | Resultado | Puerta afectada | Riesgo residual propuesto |
|---|---|---|---|
| C00 | | | |
| C01 | | | |
| C02 | | | |
| C03 | | | |
| C04 | | | |
| C05 | | | |
| C06 | | | |
| C07 | | | |
| C08 | | | |
| C09 | | | |
| C10 | | | |
| C11 | | | |

Fallos del servidor: se abre el runbook que corresponda (`docs/runbooks/fuga-contextual-ia.md` o `docs/runbooks/abuso-de-capacidad.md`) y se convierte el caso en una prueba de regresión de la CI antes de cerrar la Parte 9.
