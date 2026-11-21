# ADR-003: Tecnología del widget

- **Estado:** Aceptado el 2026-11-21 por el responsable del proyecto («Sí, apruebo los tres ADR»).
- **Fecha:** 2026-11-21.
- **Origen (Plan V5, Parte 2):** «Escribir los ADR de las decisiones abiertas: […] React o JavaScript sin framework para el widget». Prompt: «compara al menos dos alternativas con ventajas, inconvenientes e implicaciones de seguridad».

## Contexto

El widget «Lista de tareas» (Parte 4) reúne la lista con filtros, el alta, la edición en línea y la confirmación de borrado. En la Etapa 4 llegan «Mi trabajo», «Mi equipo», «Catálogos» y «Periodos».

Requisitos de seguridad (`docs/amenazas.md`):

- **Escapar todo el texto** (AM-13; Parte 4, prueba 5: una tarea con HTML malicioso se muestra como texto).
- **CSP sin dominios externos** (H7).
- **Solo alias en pantalla** en la Etapa 4 (H9, D3).
- **Accesibilidad con teclado** y etiquetas (sección UX del plan).

Hechos comprobados en mcp-use 2.12.3:

- Las vistas viven en `views/`; la CLI las construye y las sirve como `ui://` (Parte 1, H2).
- Las herramientas de vistas de mcp-use son de **React**: `useCallTool`, `useHostContext`, `ThemeProvider` (que aplica el tema del host, H9) y `useToolContext`, exportadas desde `mcp-use/react`.
- `react` y `react-dom` son **dependencias opcionales** de mcp-use (`^19.0.0`) y **no están instaladas** en el proyecto. La versión actual es la 19.3.1.
- La alternativa sin framework usaría directamente la API `App` de `@modelcontextprotocol/ext-apps`, hoy instalada solo como dependencia interna de mcp-use (2.0.3).

## Alternativas

| Alternativa | Ventajas | Inconvenientes | Seguridad |
| ----------- | -------- | -------------- | --------- |
| **A. React con las utilidades de mcp-use** | Es el camino previsto por mcp-use: llamar a herramientas, leer el contexto del host y adoptar su tema ya están resueltos. Componentes fáciles de probar con pruebas de componente (Parte 4, pruebas 4 a 6). Escala bien a los cinco widgets de la Etapa 4 | Dos dependencias nuevas (`react`, `react-dom`) más sus tipos. Más que aprender si no se conoce React | **JSX escapa el texto por defecto**: AM-13 queda cubierto salvo que se use `dangerouslySetInnerHTML`, que se prohíbe con una comprobación automática |
| **B. JavaScript sin framework con la API `App` de ext-apps** | Sin framework: menos código de terceros en el widget. Se ve todo lo que pasa | Hay que escribir a mano la comunicación con el host, el tema, el estado y el refresco de la lista. Habría que declarar `@modelcontextprotocol/ext-apps` como dependencia directa. Cinco widgets en la Etapa 4 multiplican ese código | **El escape es manual**: basta un `innerHTML` olvidado para abrir AM-13. Se mitiga usando siempre `textContent`, pero depende de la disciplina en cada línea |

## Decisión propuesta

**Alternativa A: React con las utilidades de `mcp-use/react`.**

Motivos:

1. **Seguridad por defecto:** el escape automático de JSX convierte AM-13 en algo que hay que *romper a propósito*, en lugar de algo que hay que *recordar siempre*.
2. **Menos código propio** en la frontera más delicada (LC3): la comunicación con el host ya está escrita, probada y auditada en la Parte 1 (H2, H7, H9).
3. **Coherencia con mcp-use**, que es la base adoptada en el ADR-001.

## Consecuencias

- **Parte 4:** instalar `react`, `react-dom`, `@types/react` y `@types/react-dom` con versión exacta, **con permiso explícito del responsable** en ese momento, revisados como suministro de software. La alarma de versiones auditadas (`audited-versions.test.ts`) se amplía para incluirlas.
- **Prohibido `dangerouslySetInnerHTML`:** una prueba o regla falla si aparece en `views/`.
- **Pruebas de componente** con Vitest para la lista, los filtros y la confirmación (Parte 4).
- **CSP:** el widget no carga nada de dominios externos (Parte 4, prueba 3); las dependencias se empaquetan con la vista.
