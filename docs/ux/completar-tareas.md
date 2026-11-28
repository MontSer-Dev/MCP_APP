# Completar una tarea

Pedido de la persona responsable del proyecto (cierre de la Parte 13): en «Mi trabajo» hace falta poder cerrar una tarea, y **una tarea que nunca se ha empezado no se puede completar**.

## La regla

`completar_tarea` solo acepta pasar una tarea a «completada» si:

1. **Se ha empezado alguna vez:** tiene al menos una sesión de trabajo no anulada, abierta o cerrada. Si no, responde «Empieza la tarea antes de completarla.».
2. **No está en marcha:** si su cronómetro sigue corriendo, responde «Para el cronómetro antes de completar la tarea.».

Lo que **no** exige sesiones: devolver una tarea a «pendiente», y repetir «completada» sobre una tarea que ya lo está (la herramienta sigue siendo idempotente).

La regla está en el servicio de tareas del dominio (`src/domain/task-service.ts`, `assertCanComplete`), así que vale para quien llame: el botón de «Mi trabajo», la casilla de «Mis tareas» y el modelo. Desde «Mis tareas» tampoco se pueden completar tareas sin empezar.

## En la interfaz

- «Mi trabajo» tiene un botón **Completar** en cada tarea abierta. Va desactivado, con el aviso «Empieza la tarea antes de completarla.», hasta que la tarea se ha empezado.
- La tarea en marcha no aparece en la lista de abiertas (está en «En marcha»): hay que parar el cronómetro antes. Parar no completa la tarea: sigue abierta y se puede volver a empezar.
- `mi_trabajo` envía, por cada tarea abierta, `empezada: true|false` (campo nuevo de su salida, recogido en el catálogo revisado de herramientas).

## Cómo se comprueba

- `SessionRepository.taskIdsWithSessions` (memoria y PostgreSQL, mismo contrato): una tarea cuenta como empezada con una sesión abierta o cerrada; las anuladas y las de otro propietario no cuentan.
- `test/domain/task-complete-needs-start.test.ts`: la regla en el dominio. `test/server-composition.test.ts`: el servidor real tiene la regla conectada.
- Los datos de ejemplo (`LOCAL_DEMO_DATA`) crean para su tarea completada una sesión cerrada de una hora, para cumplir la regla.

## Tareas que ya existen

Las tareas abiertas que se crearon sin empezarlas no se pueden completar hasta que se empiecen una vez. Las ya completadas no cambian.
