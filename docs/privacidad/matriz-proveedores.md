# Matriz de proveedores

**Origen (Plan V5, Parte 0, Refuerzo V3):** «Crear docs/privacidad/[…] matriz-proveedores.md».

**Estado:** borrador de la Parte 2 (T7). Se completa en la Parte 10, antes de usar datos reales. Regiones, subencargados, contratos y retención **no se han verificado todavía**: se revisan en la documentación oficial de cada proveedor y con quien tenga competencia legal.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

| Proveedor | Servicio | Qué datos recibe | Finalidad | Región de procesamiento | Subencargados | Contrato o DPA | Retención en el proveedor | Estado de la revisión |
| --------- | -------- | ---------------- | --------- | ----------------------- | ------------- | -------------- | ------------------------- | --------------------- |
| Anthropic | Claude (host y modelo): Claude web y Claude Desktop | Mensajes de la persona y todo lo que devuelve el servidor (H9): campos permitidos de las tareas y, en la Etapa 4, alias, catálogos y horas dentro del ámbito | Asistente de IA y ejecución del widget | A verificar | A verificar | A verificar | A verificar | Pendiente (Parte 10) |
| OpenAI | ChatGPT (host y modelo), solo si se usa (Parte 9, tarea 4) | Igual que la fila anterior | Igual que la fila anterior | A verificar | A verificar | A verificar | A verificar | Pendiente; solo si se adopta |
| Hosting de producción | Servidor, PostgreSQL y Keycloak (Parte 8) | Todos los datos guardados | Alojamiento | Producción local (Parte 8, PR C): el propio equipo del responsable, sin proveedor externo. Servidor remoto: sin decidir | A verificar con el proveedor remoto | A verificar con el proveedor remoto | Según la política de retención y las copias | Pendiente: proveedor remoto en la PR D (fuera de la Parte 8, L2). Alojar en la UE no basta por sí solo para descartar transferencias internacionales |
| GitHub | Repositorio, CI y pull requests | Código y datos sintéticos; nunca datos reales (barrido automático, Parte 0) | Desarrollo | No aplica a datos personales del servicio | — | — | — | Revisado: sin datos personales del servicio |
| PostHog | Telemetría de mcp-use | Nada: desactivada con `MCP_USE_ANONYMIZED_TELEMETRY=false` (Parte 0, T11) | — | — | — | — | — | Revisado: desactivada (`docs/privacidad/telemetria.md`) |
| Keycloak | Proveedor de identidad | Cuentas de las personas usuarias | Autenticación | Autoalojado con el hosting: en la producción local, en el propio equipo (realm `mcp-app`, base `keycloak`) | — | No es un proveedor externo | Según T-3 del registro | Revisado en la producción local (Parte 8, C4); servidor remoto con la PR D |
| Registros de imágenes (Docker Hub, `gcr.io`, `quay.io`) y npm | Descarga de imágenes fijadas por digest y del paquete `mcp-remote` | Nada del servicio: solo las descargas | Suministro de software | No aplica a datos personales del servicio | — | — | — | Revisado: sin datos personales del servicio (Parte 8, C4) |
| Let's Encrypt u otra autoridad pública | Certificado HTTPS del servidor remoto (solo con la PR D) | El nombre de dominio público | Cifrado del tráfico | A verificar | A verificar | A verificar | A verificar | Pendiente (PR D); la producción local usa la autoridad propia de Caddy |

## Almacenamiento y cachés de la producción local (Parte 8, C4)

Refuerzo V3: «inventario de […] almacenamiento/cachés del host». Dónde quedan datos en la producción local:

| Dónde | Qué guarda | Protección | Retención |
| ----- | ---------- | ---------- | --------- |
| Volumen `mcp-app-produccion_pgdata` | Tareas, identidades (emisor y `subject`), auditoría y la base de Keycloak (cuentas y sesiones) | Red interna sin salida; roles separados (ADR-002); `scram` en todas las conexiones | Según la política de retención |
| `C:\mcp-app-copias` | Copias de `mcp_app` y `keycloak` | Cifradas con la clave pública (OpenPGP con integridad); la clave privada vive fuera del equipo | Las 7 últimas de cada base (PRIV-002) |
| Volumen `mcp-app-produccion_caddy-data` | Certificados y la autoridad local de Caddy | Solo Caddy lo monta | Mientras exista el volumen |
| Registros de los contenedores (`docker logs`) | Arranque, errores y avisos de cada servicio. La aplicación no registra datos sensibles; si Keycloak registra los inicios de sesión fallidos, está sin comprobar | Solo en el equipo | Hasta borrar el contenedor; a definir en la Parte 10 |
| Equipo de la persona usuaria: `%USERPROFILE%\.mcp-auth` | Tokens de `mcp-remote` | Solo la cuenta de Windows de la persona | Hasta que caducan o se borra la carpeta |
| Equipo de la persona usuaria: Claude Desktop | Las conversaciones, con los resultados de las herramientas | Fila Anthropic de esta matriz | Según Anthropic (pendiente, Parte 10) |
