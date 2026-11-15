---
name: cerrar-parte
description: "Trigger: cerrar parte, cierre de parte, /cerrar-parte. Cierra una parte del plan verificando cada criterio con evidencia observada."
disable-model-invocation: true
license: Apache-2.0
metadata:
  author: "mcp-app-tareas"
  version: "1.0"
---

## Activation Contract

Úsala solo cuando la persona la pida para cerrar una parte del plan (`/cerrar-parte`).

## Hard Rules

- Nada se marca como hecho sin evidencia observada en este momento: ejecuta el comando o pide la captura. Una afirmación sin evidencia deja el criterio «pendiente».
- No borres ramas, ficheros de prueba ni datos antes de ver el resultado que demuestran.
- Cita los criterios del plan literalmente; no los resumas ni añadas otros.
- Los commits se hacen dentro del contenedor; el push y la PR los hace la persona.
- Sin datos reales, secretos ni datos personales en el documento, la PR o la memoria.

## Decision Gates

| Situación | Acción |
|---|---|
| Criterio cumplido con evidencia | «Cumplido» y la evidencia |
| Criterio sin evidencia o con evidencia antigua | Vuelve a comprobarlo; si no se puede, «pendiente» |
| Criterio que el plan aplaza a otra parte | «Preparado» y la parte donde se completa |
| Riesgo aceptado por la persona | Lístalo con la decisión y su fecha de revisión |

## Execution Steps

1. Lee el documento ODD de la parte (`odd/tasks/parte-NN-….md`) hasta `## Log`: especificaciones, tareas y decisiones.
2. Para cada criterio de aceptación de la parte, vuelve a comprobarlo ejecutando su comando (`npm test`, `lint`, `typecheck`, `format:check`, pruebas negativas…) o pide la captura a la persona.
3. Revisa los refuerzos V3 y V4 de la parte en `docs/plan/Plan_MCP_App_V5.md` y sus filas en `docs/seguridad/matriz-requisitos-v4.md`; actualiza evidencia y estado.
4. Actualiza la tabla de tareas, la línea `Estado:` y añade la entrada de cierre al `## Log`.
5. Prepara el título y la descripción de la PR de cierre.

## Output Contract

Tabla: criterio (literal), estado (cumplido, preparado, pendiente), evidencia. Después: riesgos aceptados, tareas pendientes y siguiente parte.

## References

- `docs/plan/Plan_MCP_App_V5.md`: criterios y refuerzos de cada parte.
- `docs/seguridad/matriz-requisitos-v4.md`: requisitos verificables V4.6.
