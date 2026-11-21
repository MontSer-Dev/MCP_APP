# Bocetos de los widgets

**Origen (Plan V5, Parte 2):** «se bocetan los widgets (lista de tareas y, para la Etapa 4, «Mi trabajo», «Mi equipo», «Catálogos», «Periodos» e informe) y se revisan contigo antes de programarlos». Criterio UX de la Parte 2: «Bocetos de los widgets revisados y aprobados por ti».

**Estado:** bocetos de la Parte 2, aprobados por el responsable del proyecto el 2026-11-21 («Sí, apruebo los bocetos con la opción A»). Son esquemas de contenido y comportamiento, no diseño visual: el aspecto final adopta el tema del host (principio 5).

**Datos:** todos los ejemplos son ficticios.

## Principios que aplican todos los widgets

Vienen de la sección de experiencia de usuario del plan y del modelo de amenazas:

- **Lo esencial primero:** el widget vive en un espacio estrecho dentro del chat; las listas largas e informes se abren a pantalla completa.
- **La información nunca depende solo del color:** cada estado o aviso lleva un icono y un texto, por ejemplo «⚠ Más de 9 h», no solo naranja (WCAG 2.2 AA).
- **Todo se usa con teclado:** orden de tabulación lógico, foco visible, `Esc` cierra diálogos, etiquetas en todos los controles.
- **Deshacer mejor que confirmar:** las acciones reversibles muestran «Deshacer» unos segundos; la confirmación se reserva para borrar, cerrar el mes y reabrirlo, y así no se vuelve rutina.
- **Todo el texto se muestra como texto:** nunca se interpreta HTML (AM-13; ADR-003, React escapa por defecto).
- **Solo alias en pantalla** en la Etapa 4 (D3, H9). El nombre visible aparece solo en el Excel descargado.
- **Mensajes en el lenguaje del negocio, que dicen qué hacer:** «El título no puede estar vacío», no «validation error».

## Etapas 1 a 3: «Lista de tareas»

Se abre con `listar_tareas`. Reúne la lista, los filtros, el alta, la edición en línea y el borrado.

```text
┌─ Mis tareas ──────────────────────────────────────────── [⛶] ┐
│ Estado: [Pendientes ▾]   Prioridad: [Todas ▾]                 │
│                                                               │
│ [+ Nueva tarea]                                               │
│                                                               │
│ ☐  Comprar pan                         ▲ Alta    📅 25-nov   │
│ ☐  Revisar presupuesto de ejemplo      ● Media               │
│ ☑  Llamar al proveedor ficticio        ▼ Baja    ✓ Hecha     │
│                                                               │
│ Mostrando 3 de 3                                              │
└───────────────────────────────────────────────────────────────┘
```

- **Filtros:** listas desplegables de estado (Pendientes, Completadas, Todas) y prioridad. Cambiar un filtro vuelve a llamar a `listar_tareas` (Parte 4, prueba 6).
- **Prioridad y estado con icono y texto:** ▲ Alta, ● Media, ▼ Baja; ✓ Hecha.
- **Más de 100 tareas** (tope del contrato): «Mostrando 100 de 230. Filtra por estado o prioridad para ver el resto.»
- **Lista vacía:** «No tienes tareas pendientes. Pulsa "Nueva tarea" o pídeselo al asistente.»
- **[⛶]** abre la lista a pantalla completa.

**Completar (reversible, sin confirmación):**

```text
│ ☑  Comprar pan                                                │
│ ┌──────────────────────────────────────────────┐              │
│ │ Tarea completada.              [Deshacer]    │  (5 s)       │
│ └──────────────────────────────────────────────┘              │
```

Marcar la casilla llama a `completar_tarea`. «Deshacer» la devuelve a pendiente con otra llamada.

**Nueva tarea:**

```text
┌─ Nueva tarea ─────────────────────────────────────────────────┐
│ Título *       [_____________________________________]  0/120  │
│ Prioridad      ( ) Baja  (•) Media  ( ) Alta                   │
│ Fecha límite   [ dd-mm-aaaa 📅 ]                               │
│ Descripción    [_____________________________________] 0/1000  │
│ ⓘ No incluyas datos personales de otras personas.              │
│                                      [Cancelar]  [Crear tarea] │
└───────────────────────────────────────────────────────────────┘
```

- Los contadores avisan antes de pasar el límite. El botón se desactiva con el título vacío.
- El recordatorio de datos de terceros es obligatorio (D1; CLAUDE.md).
- Errores junto al campo: «El título no puede estar vacío», «El título admite como máximo 120 caracteres».
- Objetivo UX de la Parte 5: crear una tarea en menos de 30 segundos.

**Editar (en línea, reversible):** al pulsar el título o `Enter` sobre la fila, los campos se vuelven editables con «Guardar» y «Cancelar». Tras guardar, «Cambios guardados. [Deshacer]» durante 5 segundos (vuelve a los valores anteriores con otra llamada a `editar_tarea`).

**Borrar (confirmación clara, dos pasos con el servidor):**

```text
┌─ ¿Borrar esta tarea? ─────────────────────────────────────────┐
│ «Comprar pan»                                                  │
│                                                                │
│ La tarea desaparecerá de tu lista.                             │
│                                                                │
│                                   [Cancelar]  [Borrar tarea]   │
└───────────────────────────────────────────────────────────────┘
```

1. El menú de la fila (`⋯` → «Borrar») llama a `borrar_tarea` **sin** permiso; el servidor devuelve `confirmacion_requerida` con el permiso temporal.
2. El diálogo muestra el título de la tarea (como texto) para comprobar que es la correcta. **El foco empieza en «Cancelar»**, y `Esc` cancela.
3. «Borrar tarea» llama otra vez a `borrar_tarea` **con** el permiso. Si caducó: «Ha pasado demasiado tiempo. Vuelve a intentarlo.»
4. Resultado: «Tarea borrada.» Sin «Deshacer» en el widget: la recuperación del borrado lógico (30 días) es administrativa (ver «Punto a decidir»).

## Etapa 4: «Mi trabajo» (técnicos, D13)

```text
┌─ Mi trabajo ─────────────────────────────── Hoy: 5 h 40 min ──┐
│ EN MARCHA                                                      │
│ ⏱ 01:25:10  Revisión de red · CLIENTE-A · PRE-041   [Parar]   │
│ ⏱ 09:12:03  Soporte · CLIENTE-B   ⚠ Más de 9 h      [Parar]   │
│                                                                │
│ MIS TAREAS ABIERTAS                                            │
│ ▶ [Empezar]  Migración de correo · CLIENTE-C · Proyecto X     │
│ ▶ [Empezar]  Incidencia impresora · CLIENTE-A                 │
│                                                                │
│ [+ Nueva tarea]   [+ Crear y empezar]                          │
└───────────────────────────────────────────────────────────────┘
```

- **Iniciar una tarea existente en 3 interacciones o menos** (criterio de la Parte 12): abrir «Mi trabajo» y pulsar «Empezar».
- **Cronómetros siempre visibles**, con el tiempo transcurrido; **aviso antes de las 10 horas** con icono y texto (⚠ Más de 9 h), no solo color.
- **Máximo dos simultáneos** (D7): con dos en marcha, «Empezar» explica «Para uno de los cronómetros antes de empezar otro».
- **Empezar y parar no piden confirmación** (D7): son escrituras acotadas, con la hora del servidor.
- **«Crear y empezar»:** formulario con cliente (búsqueda escribiendo parte del nombre), subcliente, proyecto, presupuesto y bloque, elegidos de listas. Recuerda los últimos usados. Error al momento: «Este subcliente no pertenece al cliente elegido».
- Las descripciones llevan el recordatorio de datos de terceros (D1).

## Etapa 4: «Mi equipo» (responsables, solo lectura, D14)

```text
┌─ Mi equipo · semana 47 ───────────────────────────────── [⛶] ┐
│ Total del equipo: 112 h                                        │
│                                                                │
│ TEC-0003   38 h  ██████████████████                            │
│ TEC-0007   36 h  █████████████████                             │
│ TEC-0012   38 h  ██████████████████                            │
│                                                                │
│ ⚠ Horas sin presupuesto: 6 h (TEC-0007)                        │
│ ⚠ Cronómetro abierto más de 10 h: TEC-0012 · Soporte           │
└───────────────────────────────────────────────────────────────┘
```

- **Solo alias**, nunca nombres (D3, D5).
- **Solo lectura**: sin botones de editar ni corregir (D8: el responsable no escribe tareas ni horas).
- **Solo las fechas en que cada técnico estuvo a su cargo** (matriz de acceso).
- Los avisos llevan icono y texto. Las barras acompañan a la cifra, no la sustituyen.

## Etapa 4: «Catálogos» (todos los roles, D9, D10, D12)

```text
┌─ Catálogos ───────────────────────────────────────────── [⛶] ┐
│ [Clientes] [Subclientes] [Proyectos] [Bloques] [Presupuestos] │
│ Buscar: [acme______]                                           │
│                                                                │
│ CLIENTE-A           ● Activo                 [Editar] [⋯]     │
│ CLIENTE-A Norte     ○ Desactivado            [Editar] [⋯]     │
│                                                                │
│ [+ Nuevo cliente]                                              │
└───────────────────────────────────────────────────────────────┘
```

- **Presupuestos:** pestaña de solo lectura salvo para Administración (D10); quien no lo es ve «Solo Administración puede modificar presupuestos».
- **Lo que tiene horas no se borra, se desactiva** (D12). El menú `⋯` ofrece «Desactivar», con la explicación «Seguirá en los informes, pero no se podrá elegir en tareas nuevas».
- **Aviso de posibles duplicados** al crear un cliente (D12): «Ya existe "CLIENTE-A" (activo). ¿Es el mismo?» con [Usar el existente] y [Crear de todos modos].
- **Solo desde el widget**, nunca desde el modelo (D12): las herramientas de catálogo son «solo App».

## Etapa 4: «Periodos» (Administración, D11)

```text
┌─ Periodos ────────────────────────────────────────────────────┐
│ Noviembre 2026    ● Abierto                    [Cerrar mes]   │
│ Octubre 2026      🔒 Cerrado (03-nov, Admin)   [Reabrir]      │
│ Septiembre 2026   🔒 Cerrado (02-oct, Admin)   [Reabrir]      │
└───────────────────────────────────────────────────────────────┘
```

- **Cerrar y reabrir piden confirmación y autorización reforzada** con permiso temporal del servidor (Anexo V4.3). Son de impacto económico (CLAUDE.md: «exigir confirmación humana en interfaz confiable»).
- El diálogo de cierre resume lo que pasará: «Con el mes cerrado, nadie podrá modificar tareas ni horas de noviembre». El foco empieza en «Cancelar».
- **Cada cierre y reapertura queda auditado** (quién y cuándo), y se muestra en la lista.

## Etapa 4: informe mensual

En la conversación:

```text
Persona:    Genera el informe de noviembre.
Asistente:  He generado el informe de noviembre de tu equipo: 112 h en
            3 clientes. Puedes descargarlo en el widget.
```

```text
┌─ Informe · noviembre 2026 ────────────────────────────────────┐
│ Alcance: tu equipo (3 técnicos)                                │
│ Total: 112 h · 3 clientes · 5 presupuestos                     │
│                                                                │
│ [⬇ Descargar Excel]   El enlace caduca en 5 minutos.           │
└───────────────────────────────────────────────────────────────┘
```

- **El modelo solo recibe los totales** (D3); el detalle va en el Excel.
- **Enlace de un solo uso, que caduca y no funciona con otra identidad** (Parte 13, prueba 7).
- El Excel tiene el mismo aspecto que el actual (criterio de la Parte 13) y muestra el nombre visible y el alias (D3).
- **Pedirlo en una frase o un clic** (criterio de la Parte 13).

## Decisión: sin «Deshacer» tras borrar

El borrado de tareas es **lógico y reversible durante 30 días** (AM-11 y `politica-retencion.md`). Se estudiaron dos opciones:

- **A:** confirmación antes de borrar, sin «Deshacer»; la recuperación queda para Administración. Encaja con el catálogo del plan («Solo App, con confirmación») y no añade herramientas.
- **B:** confirmación y además «Deshacer» durante unos segundos, con una herramienta nueva de restaurar fuera del catálogo.

**Decisión del responsable: A.** La confirmación cubre el error y no se amplía la superficie con una sexta herramienta.
