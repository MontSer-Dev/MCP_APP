# Evaluación de impacto (EIPD): cribado inicial

**Origen (Plan V5, Parte 0, Refuerzo V3):** «Crear docs/privacidad/[…] evaluacion-eipd.md (cribado inicial)».

**Estado:** cribado de la Parte 2 (T7). Se completa en la Parte 10, antes de usar datos reales. Si el cribado concluye que hace falta una EIPD completa, se hace antes de usar datos reales.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10. Las conclusiones se validan con quien tenga competencia legal.

## Cribado

Las respuestas se refieren a la Etapa 4, la única con datos reales. En las Etapas 1 a 3 todos los datos son ficticios.

| Pregunta | Respuesta (sí / no / a validar) | Justificación |
| -------- | ------------------------------- | ------------- |
| ¿Se tratan datos de personas trabajadoras (horas, tareas, actividad)? | Sí | Sesiones de tiempo y tareas de los técnicos (T-2 del registro) |
| ¿Se evalúa o supervisa de forma sistemática a esas personas? | A validar | La finalidad declarada no es supervisar (D7: no es control de jornada ni evaluación del rendimiento). Pero los responsables ven las horas de su equipo y «Mi equipo» avisa de cronómetros abiertos más de 10 horas (D14): en la práctica puede percibirse como supervisión. Medidas: finalidad limitada, Dirección en agregado salvo motivo auditado (D2), umbral mínimo en los agregados (PRIV-003) |
| ¿Se combinan datos de varias fuentes? | Sí | Importación de catálogos (Parte 11) e identidades del proveedor de identidad (Etapa 3) |
| ¿Intervienen proveedores de IA u otros terceros que reciben datos? | Sí | El proveedor del host recibe todo lo que devuelve el servidor (H9): alias, catálogos y horas dentro del ámbito |
| ¿Hay transferencias fuera del Espacio Económico Europeo? | A validar | Depende de la región de procesamiento del proveedor del host y del hosting (`matriz-proveedores.md`, sin verificar) |
| ¿Se usan tecnologías nuevas cuyo impacto no está bien conocido? | Sí | Modelos de lenguaje con herramientas (MCP y MCP Apps): riesgos de inyección de prompts y de exposición de datos al modelo (`docs/amenazas.md`) |

## Conclusión del cribado

Se cumplen al menos tres criterios con «sí»:

- datos de personas trabajadoras;
- terceros de IA que reciben datos;
- tecnologías nuevas.

Otros dos quedan «a validar»: supervisión y transferencias.

**Propuesta: hacer una EIPD completa antes de usar datos reales** (Parte 10), salvo que quien tenga competencia legal concluya otra cosa con estos mismos datos. Esta conclusión no es una opinión jurídica: es el resultado del cribado, que se valida en la Parte 10.
