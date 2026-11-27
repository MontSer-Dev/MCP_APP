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

## Colores de los botones

Pedido de la persona responsable del proyecto, para que el formulario se distinga mejor:

| Botón | Color |
| --- | --- |
| **Crear** | Verde |
| **Crear y empezar** | Verde más oscuro |
| **Cancelar** | Rojo |
| **+ Nueva tarea** (en las dos vistas) | Verde |
| **Empezar** (en «Mi trabajo») | Azul |

En el tema claro el texto es blanco sobre cada color. En el **tema oscuro los dos verdes son más claros** (verde 81c784 y 4caf50) con texto oscuro encima, porque un verde claro con texto blanco no llega al contraste necesario; rojo y azul no cambian. La prueba `test/views/lista-tareas/styles.test.ts` exige un contraste de al menos 4,5 en el tema claro y en el oscuro. La paleta (`--nt-rojo`, `--nt-verde`, `--nt-verde-oscuro`, `--nt-azul`) vive en `new-task-form.css`, y los dos widgets la reutilizan para sus propios botones.

## Colores de «Mi equipo»

Mismo criterio en el otro widget que los usa (`views/mi-equipo/styles.css`):

| Elemento | Color |
| --- | --- |
| **Semana anterior** | Azul, texto blanco |
| **Semana siguiente** | Verde (verde claro con texto oscuro en el tema oscuro) |
| **Barras de horas** | Relleno azul clarito con un **contorno azul oscuro** |

El contorno de la barra existe por una decisión de la persona responsable (opción A): un azul claro liso solo llega a contraste 1,7 sobre la pista pálida, y el mínimo de accesibilidad para elementos gráficos es 3, así que el 3 se exige al contorno frente al fondo (`test/views/mi-equipo/styles.test.ts`). La cifra de horas sigue siendo el dato; la barra la acompaña.
