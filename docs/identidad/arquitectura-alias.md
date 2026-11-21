# Arquitectura de alias

**Origen (Plan V5, Parte 0, Refuerzo V4):** «Crear […] docs/identidad/arquitectura-alias.md».

**Estado:** borrador de la Parte 2 (T7), basado en el Anexo V4.2 y en las decisiones D3, D5, D6 y D15. Se completa en la Parte 10, antes de usar datos reales.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

**Reglas de CLAUDE.md que esta arquitectura debe cumplir:** en el chat solo circula el alias del técnico (TEC-0001) y el `tecnico_id` se queda en el servidor; nunca se almacenan tokens: la identidad se resuelve por emisor y `subject` (D5); la identidad del usuario sale solo del contexto autenticado del servidor, nunca de los argumentos de una herramienta ni de la interfaz.

## Cómo se resuelve la identidad

1. El host llama al servidor con un token emitido por Keycloak.
2. El servidor verifica el token (firma, emisor, caducidad, destinatario; `docs/auditoria-mcp-use.md`, H3) y toma su emisor y su `sub`.
3. El **servicio de identidad**, único con acceso al almacén de identidad, traduce `(emisor, subject)` a `tecnico_id`.
4. El resto del servidor trabaja solo con `tecnico_id`; hacia fuera solo sale el alias.

El token no se guarda nunca (D5). El alias **no es una credencial**: no prueba identidad ni propiedad, y no se acepta como sustituto de la identidad (Anexo V4.2).

## Componentes

| Componente | Qué guarda | Quién puede leerlo | Quién puede escribirlo |
| ---------- | ---------- | ------------------ | ---------------------- |
| Almacén de identidad | `(identity_issuer, identity_subject) → tecnico_id` | Solo el rol del servicio de identidad; el rol de la aplicación no (D6) | Interfaz administrativa fuera del chat (D15), con comprobación administrativa |
| Tabla de técnicos | `tecnico_id`, alias, nombre visible, rol, activo, fecha de baja | El servidor (rol de la aplicación); el nombre visible solo para el Excel (D3) | Interfaz administrativa (D15) |
| Datos restringidos | Nombre completo | Administración, con permiso específico y trazado | Interfaz administrativa (D15) |
| Asignaciones | Técnico → responsable, desde y hasta | El servidor, para decidir qué ve cada responsable | Interfaz administrativa (D15) |
| Datos operativos (tareas, sesiones) | Referencias a `tecnico_id` | Según la matriz de acceso | El propio técnico (D8) |

## Reglas del alias

- **Formato:** `TEC-` seguido de cuatro cifras (TEC-0001). Se amplía a más cifras si hiciera falta, sin cambiar los alias existentes.
- **Asignación:** secuencial por la interfaz administrativa; **nunca derivado del nombre** ni de ningún dato personal (PRIV-003).
- **Único, persistente y no reutilizable:** un alias dado de baja no se asigna a otra persona (ALIAS-001).
- **Cambio de proveedor de identidad:** se conservan `tecnico_id` y alias, y se migra el vínculo `(emisor, subject)` tras comprobación administrativa (Anexo V4.2).
- **Prohibido exponer el almacén:** ninguna herramienta MCP resuelve identidades ni lista correspondencias; no se exporta en informes, copias de prueba ni telemetría (Anexo V4.2).

## Requisitos relacionados (matriz V4)

`ALIAS-001` a `ALIAS-008`: ver `docs/seguridad/matriz-requisitos-v4.md`. Se verifican en la Parte 10; las Partes 3 y 4 solo preparan el esquema (V4.9).
