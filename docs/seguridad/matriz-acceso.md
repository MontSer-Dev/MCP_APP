# Matriz de acceso

**Origen:**

- Plan V5, Parte 0, Refuerzo V4: «matriz de acceso usuario × rol × equipo × periodo × finalidad × detalle; responsables y evidencias obligatorias».
- Parte 2, Refuerzo V3: «Definir S2: matriz actor × herramienta × recurso × rol × impacto; diferenciar llamadas del modelo y del widget cuando corresponda, con decisiones de autorización en servidor. Una confirmación del widget no equivale por sí misma a una prueba de intención humana».

**Estado:** diseño de la Parte 2, pendiente de revisión del responsable del proyecto. Se completa en la Parte 10 (roles, jerarquía y autorización), antes de usar datos reales.

**Sin datos reales:** los usuarios se identifican por rol o por alias (TEC-0001), nunca por nombre.

## Reglas que aplica toda la matriz

1. **Una sola función decide.** Cada fila la aplica `autorizar()` en el servidor (`docs/arquitectura.md`). Si una combinación no aparece en esta matriz, se deniega.
2. **El canal no es un permiso.** La columna «Canal previsto» indica quién debería llamar: el modelo, el widget («App») o ambos. La autorización tiene que valer igual aunque llame el otro:
   - el servidor no distingue al widget del modelo, porque `visibility: ["app"]` la aplica el host (H2) y `clientInfo` se declara sin comprobar (MCP-001);
   - por eso ninguna fila concede más permisos por venir del widget.
3. **La confirmación del widget no prueba intención.** Las acciones marcadas con «Permiso temporal» exigen una autorización del servidor de un solo uso, vinculada a usuario, acción, recurso y caducidad (Anexo V4.3), además de la confirmación en pantalla.
4. **Identidad y ámbito los pone el servidor.** El usuario sale del token validado; el rol, el equipo y el historial de asignaciones, de la base de datos. Nunca de argumentos.
5. **Un recurso fuera del ámbito responde «no encontrada»**, sin revelar que existe.

**Niveles de impacto:**

| Nivel | Significado |
| ----- | ----------- |
| Bajo | Lectura dentro del propio ámbito |
| Medio | Escritura reversible (crear, completar, editar) |
| Alto | Borrado (aunque sea lógico), datos de otras personas, cierre o reapertura de mes, presupuestos o exportaciones globales |

## Etapas 1 a 3: tareas

Política vigente (CLAUDE.md): cada usuario solo accede a sus propias tareas.

| Herramienta | Canal previsto | Actor | Recurso | Acción | Condición en el servidor | Impacto | Evidencia (prueba) |
| ----------- | -------------- | ----- | ------- | ------ | ------------------------ | ------- | ------------------ |
| `listar_tareas` | Modelo y App | Usuario autenticado | Sus tareas no borradas | Leer, con filtros de estado y prioridad | Filtro de propietario en la consulta; tope de registros; solo campos permitidos | Bajo | Parte 3, prueba 5; Parte 4, prueba 1; Parte 7, prueba 6 |
| `crear_tarea` | Modelo y App | Usuario autenticado | Una tarea nueva propia | Crear | Contrato estricto (sin identificadores de usuario); límites de longitud; máximo 500 tareas; límite de escrituras por persona | Medio | Parte 3, pruebas 1 a 4; Parte 5, prueba 1; T4 |
| `completar_tarea` | Modelo y App | Propietario | Una tarea propia | Cambiar estado (pendiente ↔ completada) | Tarea ajena: «no encontrada»; límite de escrituras por persona | Medio | Parte 3, prueba 6; Parte 5, prueba 2 |
| `editar_tarea` | Solo App | Propietario | Una tarea propia | Cambiar título, descripción, prioridad o fecha límite | Igual que completar; `visibility: ["app"]` declarada | Medio | Parte 3, prueba 6; Parte 5, pruebas 3 y 4 |
| `borrar_tarea` | Solo App, con confirmación | Propietario | Una tarea propia | Borrado lógico, auditado | **Permiso temporal** de un solo uso; `visibility: ["app"]`; auditoría | Alto | Parte 5, prueba 5; prueba nueva de permiso temporal (AM-11) |

**Ningún actor** puede leer ni escribir tareas de otros usuarios en estas etapas, en ninguna herramienta (Parte 7, prueba 6).

## Etapa 4: roles

Roles (D5, D15): técnico, responsable, Administración y Dirección. Los usuarios, roles, alias y asignaciones se gestionan fuera del chat (D15). No hay herramienta MCP para ello.

### Lectura

| Rol | Tareas y horas | Periodo | Detalle permitido | Finalidad | Canal | Impacto | Evidencia |
| --- | -------------- | ------- | ----------------- | --------- | ----- | ------- | --------- |
| Técnico (TEC-0001) | Las suyas | Todos los suyos | Detalle con su alias (D1) | Imputar sus horas (D7) | Modelo y App | Bajo | Parte 10, prueba 1 |
| Responsable | Las suyas y las de sus técnicos | Solo las fechas en que cada técnico estuvo a su cargo (asignación desde/hasta) | Detalle con alias (D1) | Seguimiento del equipo | Modelo y App; «Mi equipo», solo lectura (D14) | Alto (datos de otros) | Parte 10, pruebas 2 y 4 |
| Administración | Todas | Todos | Detalle con alias | Administración, facturación y cierre | Modelo y App | Alto | Parte 10, prueba 1 |
| Dirección | Resúmenes agregados por cliente, presupuesto y proyecto | Todos | Agregados. Detalle por técnico (con alias) solo indicando el motivo, que queda auditado (D2) | Dirección | Modelo y App | Alto | Parte 10, prueba 10 |

### Escritura

| Herramienta | Canal previsto | Técnico | Responsable | Administración | Dirección | Condición extra | Impacto | Evidencia |
| ----------- | -------------- | ------- | ----------- | -------------- | --------- | --------------- | ------- | --------- |
| `crear_tarea` | Modelo y App | Sí, propia | No | No | No | Mes abierto; sin mezclar clientes | Medio | Parte 10, prueba 9 |
| `editar_tarea` | Solo App | Sí, propia, mes abierto | No | No | No | — | Medio | Parte 10, pruebas 6 y 9 |
| `borrar_tarea` | Solo App | Sí, propia, mes abierto | No | No | No | Permiso temporal; borrado lógico (D8) | Alto | Parte 10, prueba 9 |
| `iniciar_tarea`, `parar_tarea` | Modelo y App | Sí, propias | No | No | No | Hora del servidor; máximo dos sesiones; sin confirmación (D7) | Medio | Parte 12, pruebas 1, 2 y 9 |
| `corregir_sesion`, `anular_sesion` | Solo App | Sí, propias, mes abierto | No | No | No | Auditoría con valor anterior y nuevo | Alto | Parte 10, prueba 7; Parte 12, prueba 8 |
| `gestionar_catalogo` (clientes, subclientes, proyectos, bloques) | Solo App | Sí | Sí | Sí | Sí | Solo desde el widget (D9, D12); con horas se desactiva, no se borra | Medio | Parte 11, prueba 9 |
| `gestionar_presupuestos` | Solo App | No | No | Sí | No | — (D10) | Alto | Parte 11, prueba 5 |
| `cerrar_mes`, `reabrir_mes` | Solo App | No | No | Sí | No | Permiso temporal y autorización reforzada; auditoría (D11) | Alto | Parte 10, prueba 6 |
| `generar_informe` | Modelo y App | Su ámbito | Su ámbito | Global | Resúmenes, o detalle con motivo | El modelo recibe solo totales; enlace de un solo uso si lo hay (D3) | Alto | Parte 13, pruebas 4, 7 y 8 |

Con el mes cerrado, nadie modifica tareas ni horas: para corregir, Administración reabre, el técnico corrige lo suyo y Administración vuelve a cerrar (D11).

## Plantilla para la Parte 10

Detalle por usuario de prueba (sintético). Se rellena en la Parte 10 con las pruebas de la matriz de permisos.

| Usuario (rol o alias) | Rol | Equipo | Periodo | Finalidad | Recurso y acción | Detalle permitido | Responsable | Evidencia (prueba) |
| --------------------- | --- | ------ | ------- | --------- | ---------------- | ----------------- | ----------- | ------------------ |
|                       |     |        |         |           |                  |                   |             |                    |
