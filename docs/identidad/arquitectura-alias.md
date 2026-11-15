# Arquitectura de alias

**Origen (Plan V5, Parte 0, Refuerzo V4):** «Crear […] docs/identidad/arquitectura-alias.md».

**Estado:** plantilla (Parte 0). Se elabora en la Parte 2 y se completa en la Parte 10, antes de usar datos reales.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

**Reglas de CLAUDE.md que esta arquitectura debe cumplir:** en el chat solo circula el alias del técnico (TEC-0001) y el `tecnico_id` se queda en el servidor; nunca se almacenan tokens: la identidad se resuelve por emisor y `subject` (D5); la identidad del usuario sale solo del contexto autenticado del servidor, nunca de los argumentos de una herramienta ni de la interfaz.

## Componentes

| Componente | Qué guarda | Quién puede leerlo | Quién puede escribirlo |
| ---------- | ---------- | ------------------ | ---------------------- |
|            |            |                    |                        |

## Requisitos relacionados (matriz V4)

`ALIAS-001` a `ALIAS-008`: ver `docs/seguridad/matriz-requisitos-v4.md`.
