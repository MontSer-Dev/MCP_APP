# Formulario «Nueva tarea» único

Desde el cierre de la Parte 13, «Mis tareas» y «Mi trabajo» usan **el mismo formulario** para crear una tarea. Antes eran dos: el de «Mis tareas» no dejaba elegir cliente ni proyecto, y el de «Mi trabajo» no pedía prioridad ni fecha, así que la misma tarea quedaba con o sin imputación según el botón que se pulsara.

## Campos

| Campo | Obligatorio | Dónde se exige |
| --- | --- | --- |
| Título (1 a 120 caracteres) | Sí | Formulario y servidor |
| Prioridad (baja, media, alta; «Media» viene marcada) | Sí | Formulario y servidor |
| Fecha límite | Sí | Formulario y servidor |
| Descripción (hasta 1000 caracteres) | No | |
| Cliente (se busca), presupuesto del cliente, subcliente, proyecto y bloque | No | |

`crear_tarea` exige título, prioridad y fecha límite también cuando la llama el modelo (`src/mcp/contracts.ts`, `crearTareaEntrada`), y el catálogo revisado de herramientas lo recoge (`src/security/tool-catalog.json`). `editar_tarea` no cambia, y las tareas que ya existían sin fecha siguen siendo válidas.

## Botones

- **Crear**: crea la tarea.
- **Crear y empezar**: solo en «Mi trabajo». Crea la tarea y arranca su cronómetro. Se desactiva con dos tareas en marcha (D7).

## Cómo está hecho

- El componente (`new-task-form.tsx`) y su hoja de estilos (`new-task-form.css`) existen **con el mismo contenido** en `views/lista-tareas/` y `views/mi-trabajo/`. No se comparten desde una carpeta común porque cada widget solo puede importar de la suya (`test/views/views-self-contained.test.ts`: mcp-use sirve en desarrollo solo lo que está bajo la carpeta del widget).
- `test/views/new-task-form-parity.test.ts` falla si las dos copias dejan de ser idénticas: se cambia una, se copia a la otra.
- Todo texto del catálogo (nombres de clientes) se muestra con JSX, que lo escapa. El recordatorio «No incluyas datos personales de otras personas» se mantiene (D1).
