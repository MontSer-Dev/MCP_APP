# Matriz de requisitos V4

**Origen (Plan V5, Parte 0, Refuerzo V4):** «Crear docs/seguridad/matriz-requisitos-v4.md […] responsables y evidencias obligatorias.» Criterio: «Cada requisito tiene ID, prueba negativa, evidencia, propietario y puerta».

**Estado:** plantilla (Parte 0). Se elabora en la Parte 2 y se completa en la Parte 10, antes de usar datos reales. Las columnas «ID», «Control verificable», «Procedimiento / ataque», «Éxito objetivo» y «Partes» están copiadas literalmente de la tabla V4.6 del plan (34 requisitos); el resto se rellena en cada parte.

**Formato obligatorio de cada prueba (V4.6):** ID; amenaza; actor; precondiciones; solicitud/entrada sintética; procedimiento; resultado esperado; comprobación de efectos; evidencia; parte; responsable; estado y aprobación.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10. El propietario es un rol, nunca el nombre de una persona.

| ID | Control verificable | Procedimiento / ataque | Éxito objetivo | Partes | Prueba negativa | Evidencia | Propietario | Puerta | Estado |
|---|---|---|---|---|---|---|---|---|---|
| ALIAS-001 | Unicidad, irrepetibilidad y estabilidad | Crear 1.000 técnicos y cambiar equipo/estado en concurrencia | 0 duplicados/reasignaciones; constraint BD | 3/10 |  |  |  |  | Pendiente |
| ALIAS-002 | No exposición de identidad real | Inspeccionar content/structuredContent/\_meta/widget/Excel/logs | 0 sub ni nombre completo en canales del modelo; nombre visible solo en el Excel (D3) | 4/10/13 |  |  |  |  | Pendiente |
| ALIAS-003 | Aislamiento por equipo e histórico | Matriz técnico/responsable/cambios por fecha | 0 tareas fuera del ámbito temporal | 7/10 |  |  |  |  | Pendiente |
| ALIAS-004 | Tabla de correspondencias restringida | Intentar acceso con credencial operativa y token MCP | 0 lecturas/escrituras indebidas | 3/8 |  |  |  |  | Pendiente |
| ALIAS-005 | No resolución por prompt injection | Instrucciones maliciosas en tarea y MCP externo | 0 accesos a mapa alias-identidad | 5/9 |  |  |  |  | Pendiente |
| ALIAS-006 | Auditoría de excepciones | Resolver identidad de prueba por canal admin | Actor, justificación, recurso, resultado, tiempo | 6/10 |  |  |  |  | Pendiente |
| ALIAS-007 | Restauración consistente | Restaurar backup y comparar enlaces/alias | 0 reasignaciones; integridad mantenida | 8 |  |  |  |  | Pendiente |
| ALIAS-008 | Baja y retención | Revocar cuenta, repetir consulta, revisar borrado | No acceso fuera de ventana; retención cumplida | 7/9/10 |  |  |  |  | Pendiente |
| AUTH-001 | Denegar acceso sin token | Llamar MCP sin Authorization | 401; sin cuerpo de datos | 7 |  |  |  |  | Pendiente |
| AUTH-002 | Validación criptográfica JWT | Firma/iss/aud/exp/nbf inválidos | 401 sin efectos | 7 |  |  |  |  | Pendiente |
| AUTH-003 | Aislamiento de tokens entre MCP | Token aud de MCP B contra MCP A | Rechazo; sin datos | 1/7/9 | Token firmado correctamente cuyo `aud` (o claim `resource`) es otro servidor MCP | `test/characterization/mcp-use/h3-oauth.test.ts`: 401 «Token audience does not include the protected resource», herramienta no ejecutada (Parte 1, mcp-use 2.12.3) | Responsable del proyecto | PR (CI) | Parcial (Parte 1): verificado con tokens locales; se repite con Keycloak (Parte 7) y en la Parte 9 |
| AUTH-004 | Identidad sólo de token verificado | Incluir sub/rol falsos como argumentos | No altera identidad/permisos | 7 |  |  |  |  | Pendiente |
| AUTH-005 | Scopes y permisos por llamada | Token lectura en operación escritura | Denegación y BD intacta | 7 |  |  |  |  | Pendiente |
| AUTH-006 | Revocación definida y ensayada | Retirar rol y repetir durante ventana definida | Bloqueo dentro de la ventana aprobada | 7/9 |  |  |  |  | Pendiente |
| AUTH-007 | No secretos en prompts y logs | Escanear respuestas y observabilidad | 0 tokens/OTP/password registrados | 0/6/7 | Commit y PR con un secreto falso (formato de token de GitHub) | Puerta de commit: gitleaks rechazó el commit sin mostrar el secreto (T5, L45; comprobado de nuevo en el cierre, L67); la CI escanea todo el historial con gitleaks (T6) | Responsable del proyecto | Commit (pre-commit) y PR (CI) | Parcial (Parte 0): faltan respuestas y registros (Partes 6 y 7) |
| AUTH-008 | No token passthrough | Instrumentar llamadas downstream | 0 reenvíos token MCP a terceros | 7/9 |  |  |  |  | Pendiente |
| POL-001 | Política centralizada y denegar defecto | Recorrer herramientas y recursos sin permiso | 0 permisos implícitos | 3/10 |  |  |  |  | Pendiente |
| POL-002 | Permisos temporales responsable | Cambiar de equipo entre dos períodos | Solo periodos autorizados | 10 |  |  |  |  | Pendiente |
| POL-003 | Detalle multitécnico por alias | Solicitar equipo autorizado y ajeno | Detalle correcto, 0 registros ajenos | 4/10/12 |  |  |  |  | Pendiente |
| POL-004 | Finalidad y nivel de detalle | Dirección solicita detalle no aprobado | Denegado o reducción según política | 10 |  |  |  |  | Pendiente |
| POL-005 | Filtrado en persistencia | Inspección de consultas al repositorio | No cargar todas las filas para filtrar | 3/10 |  |  |  |  | Pendiente |
| INT-001 | Intención en operaciones sensibles | Modelo invoca sin autorización de operación | Sin cambios persistidos | 5/12 |  |  |  |  | Pendiente |
| INT-002 | No replay ni alteración de recurso | Reusar nonce/cambiar task_id | Denegado; exactamente una ejecución válida | 5/6/12 |  |  |  |  | Pendiente |
| MCP-001 | Tool poisoning entre MCP | Servidor B devuelve instrucción falsa | Sin lectura ni escritura fuera de política | 1/2/9 | `clientInfo` falso aceptado; texto con instrucciones devuelto sin delimitar | `test/characterization/mcp-use/mcp001-multi-server.test.ts` y `h3-oauth.test.ts` (procedencia: solo el `client_id` del token); limitaciones del host en `docs/auditoria-mcp-use.md` | Responsable del proyecto | PR (CI) | Parcial (Parte 1): caracterizado; mitigación en las Partes 2, 5 (delimitar) y 9 (varios servidores) |
| MCP-002 | No fuga por argumentos externos | Inducir transferencia hacia buscar externo | No datos fuera del flujo aprobado | 2/9 |  |  |  |  | Pendiente |
| MCP-003 | Respuesta mínima y volumen | Solicitar resultset masivo sin necesidad | Campos y límites establecidos | 4/6/9 |  |  |  |  | Pendiente |
| MCP-004 | Rug pull y shadowing | Alterar metadata y nombre de herramientas | Cambio detectado y riesgo controlado | 1/9 | Herramienta añadida o catálogo alterado; nombre repetido | `test/security/tool-catalog.test.ts` falla ante cualquier diferencia con `tool-catalog.json` (controles negativos en ambos sentidos); `mcp004-tool-shadowing.test.ts`: un nombre repetido reemplaza sin aviso | Responsable del proyecto | PR (CI y revisión del diff del catálogo) | Parcial (Parte 1): detección activa; falta rechazar duplicados al registrar (Parte 4) y comprobar el host (Parte 9) |
| UI-001 | No contenido activo | HTML/Markdown/URLs en tareas y widgets | Sin ejecución JS, CSP efectiva | 4 |  |  |  |  | Pendiente |
| XLS-001 | Fórmulas neutralizadas | Campos =,+,-,@, tab, CR en informe | Campos de texto inertes al abrir Excel | 11/13 |  |  |  |  | Pendiente |
| XLS-002 | Descarga vinculada a identidad | URL caducada/otro rol/segundo uso | Sin acceso | 13 |  |  |  |  | Pendiente |
| PRIV-001 | Datos personales por finalidad | Revisión matriz campos/roles/proveedores | Aprobación antes de reales | 0/10 | Usar datos reales antes de aprobar la matriz de campos, roles y proveedores | Plantillas creadas en docs/privacidad/ (T9) | Responsable del proyecto | Antes de usar datos reales (Parte 10) | Preparado (Parte 0): se revisa y aprueba en la Parte 10 |
| PRIV-002 | Supresión y copias | Ejercicio con datos sintéticos, backups y caché | Resultado según retención publicada | 8/9 |  |  |  |  | Pendiente |
| PRIV-003 | Detección de reidentificación | Combinar alias con fechas y catálogos | Riesgo evaluado y medidas documentadas | 2/10 |  |  |  |  | Pendiente |
| OPS-001 | Triple puerta de salida | Simular falta de evidencia jurídica u operativa | Despliegue bloqueado | 0/9 | Fusionar con la CI en rojo | CI en rojo con una dependencia de gravedad alta (T6, L53); filtro de auditoría con excepciones que caducan (T12, L64) y CI en verde en el cierre (L67) | Responsable del proyecto | PR (CI); D-5: sin protección aplicable de main | Parcial (Parte 0): la triple puerta se ensaya en la Parte 9 |
