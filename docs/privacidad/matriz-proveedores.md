# Matriz de proveedores

**Origen (Plan V5, Parte 0, Refuerzo V3):** «Crear docs/privacidad/[…] matriz-proveedores.md».

**Estado:** borrador de la Parte 2 (T7). Se completa en la Parte 10, antes de usar datos reales. Regiones, subencargados, contratos y retención **no se han verificado todavía**: se revisan en la documentación oficial de cada proveedor y con quien tenga competencia legal.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

| Proveedor | Servicio | Qué datos recibe | Finalidad | Región de procesamiento | Subencargados | Contrato o DPA | Retención en el proveedor | Estado de la revisión |
| --------- | -------- | ---------------- | --------- | ----------------------- | ------------- | -------------- | ------------------------- | --------------------- |
| Anthropic | Claude (host y modelo): Claude web y Claude Desktop | Mensajes de la persona y todo lo que devuelve el servidor (H9): campos permitidos de las tareas y, en la Etapa 4, alias, catálogos y horas dentro del ámbito | Asistente de IA y ejecución del widget | A verificar | A verificar | A verificar | A verificar | Pendiente (Parte 10) |
| OpenAI | ChatGPT (host y modelo), solo si se usa (Parte 9, tarea 4) | Igual que la fila anterior | Igual que la fila anterior | A verificar | A verificar | A verificar | A verificar | Pendiente; solo si se adopta |
| Hosting de producción | Servidor, PostgreSQL y Keycloak (Parte 8) | Todos los datos guardados | Alojamiento | A decidir en la Parte 8 | A verificar | A verificar | Según la política de retención y las copias | Pendiente (Parte 8) |
| GitHub | Repositorio, CI y pull requests | Código y datos sintéticos; nunca datos reales (barrido automático, Parte 0) | Desarrollo | No aplica a datos personales del servicio | — | — | — | Revisado: sin datos personales del servicio |
| PostHog | Telemetría de mcp-use | Nada: desactivada con `MCP_USE_ANONYMIZED_TELEMETRY=false` (Parte 0, T11) | — | — | — | — | — | Revisado: desactivada (`docs/privacidad/telemetria.md`) |
| Keycloak | Proveedor de identidad | Cuentas de las personas usuarias | Autenticación | Autoalojado con el hosting | — | No es un proveedor externo | Según T-3 del registro | Se revisa con el hosting (Parte 8) |
