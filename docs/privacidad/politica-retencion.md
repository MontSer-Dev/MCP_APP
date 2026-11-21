# Política de retención

**Origen (Plan V5, Parte 0, Refuerzo V3):** «Crear docs/privacidad/[…] politica-retencion.md».

**Estado:** borrador de la Parte 2 (T7). Se completa en la Parte 10, antes de usar datos reales. Los plazos de la Etapa 4 son propuestas: **no se fija ningún plazo legal** hasta validarlo con quien tenga competencia legal.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

| Dato o registro | Plazo de conservación | Motivo del plazo | Qué pasa al vencer (borrado, anonimización…) | Copias de seguridad afectadas | Cómo se comprueba |
| --------------- | --------------------- | ---------------- | -------------------------------------------- | ----------------------------- | ----------------- |
| Tareas de las Etapas 1 a 3 | Hasta el paso a la Etapa 4 | Datos ficticios de aprendizaje | Borrado completo antes de cargar datos reales | Todas las de esas etapas | Comprobación en la puerta de privacidad del Anexo V4.8 |
| Tareas borradas (borrado lógico, AM-11) | Propuesta: 30 días, después borrado físico | Permite deshacer un borrado indebido | Borrado físico por una tarea programada | Se rotan con las copias | Prueba de la tarea programada (Parte 3 o 6) |
| Permisos temporales de borrado | Minutos (caducidad corta) | Prueba de intención de un solo uso (Anexo V4.3) | Inválidos al caducar o al usarse | No se copian | Prueba de permiso caducado y reutilizado |
| Sesiones de tiempo y tareas (Etapa 4) | A validar: el que exijan las obligaciones de facturación | Facturar las horas a clientes (D7) | Propuesta: anonimizar o borrar al vencer | Sí | A definir en la Parte 10 |
| Nombre completo y nombre visible | A validar: mientras dure la relación y lo que exija el histórico | Administración y Excel (D3) | Propuesta: sustituir por el alias en el histórico | Sí | A definir en la Parte 10 |
| Emisor y `subject` (almacén de identidad) | Mientras la cuenta esté activa | Autenticación | Borrado al dar de baja la cuenta; el alias se conserva en el histórico | Sí | A definir en la Parte 10 |
| Registros de auditoría | A validar | Trazabilidad y seguridad | Borrado al vencer | Sí | A definir en la Parte 10 |
| Tokens de acceso | Nunca se guardan (D5) | — | — | — | Parte 7, prueba 7: los tokens no aparecen en registros |
| Informes Excel y sus enlaces | No se guardan; el enlace caduca enseguida | Descarga puntual (D3) | Enlace inválido al caducar o al usarse | No | Parte 13, prueba 7 |
