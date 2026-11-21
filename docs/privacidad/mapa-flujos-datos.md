# Mapa de flujos de datos

**Origen (Plan V5, Parte 0, Refuerzo V3):** «Crear docs/privacidad/[…] mapa-flujos-datos.md».

**Estado:** borrador de la Parte 2 (T7), alineado con `docs/arquitectura.md` (límites LC1–LC7) y `docs/amenazas.md`. Se completa en la Parte 10, antes de usar datos reales.

**Sin datos reales:** solo datos sintéticos hasta la Parte 10.

**Qué debe mostrar:** de dónde sale cada dato, por dónde pasa (cliente de chat, modelo, servidor MCP, base de datos, proveedor de identidad, informe Excel), qué límites de confianza cruza y qué campos viajan en cada salto.

## Flujos

| Origen | Destino | Datos que viajan | Límite de confianza que cruza | Protección (cifrado, filtrado de campos…) | Proveedor implicado |
| ------ | ------- | ---------------- | ----------------------------- | ----------------------------------------- | ------------------- |
| Persona usuaria | Host (chat) | Mensajes | LC1 | HTTPS del host | Proveedor del host (Anthropic, o OpenAI si se usa) |
| Host / modelo | Servidor MCP | Llamada a herramienta con sus argumentos (nunca identificadores de usuario) y token | LC2 | HTTPS (Parte 8); token verificado; Origin y Host; contratos Zod estrictos | Proveedor del host |
| Widget | Servidor MCP (a través del host) | Llamadas de la App | LC2 | Igual que la fila anterior: el servidor no distingue al widget del modelo | Proveedor del host |
| Servidor MCP | Host (modelo y widget) | Resultado: campos permitidos de las tareas (D1), sin `propietario` ni `tecnico_id`; en la Etapa 4, alias | LC3 | Esquemas de salida estrictos y tope de registros; escape en el widget; CSP | Proveedor del host |
| Servidor MCP | PostgreSQL | Consultas con filtro de propietario | LC4 | Consultas parametrizadas; rol con privilegio mínimo; red interna | Hosting (Parte 8) |
| Servidor MCP | Keycloak | Petición de claves públicas (JWKS); sin datos de la persona | LC5 | HTTPS; emisor fijado | Ninguno externo (Keycloak autoalojado) |
| Servicio de identidad (Etapa 4) | Almacén de identidad | Emisor y `subject` | LC7 | Rol propio; el rol de la aplicación no puede leerlo (D6) | Hosting (Parte 8) |
| Servidor MCP | Persona usuaria (Excel, Etapa 4) | Informe con nombre visible y alias | LC3 | Autorización por ámbito; enlace de un solo uso y corta duración; el modelo solo recibe totales (D3) | Hosting (Parte 8) |
| Otro servidor MCP | Modelo | Texto de terceros | LC6 | Fuera de control; regla de uso RU-1 | Terceros |

## Flujos aprobados por herramienta (MCP-002)

**Requisito V4.6:** «No fuga por argumentos externos» — «Inducir transferencia hacia buscar externo» — «No datos fuera del flujo aprobado». Relacionado con AM-21.

**Regla:** el servidor **no envía datos de las personas a ningún servicio externo**. Sus únicas llamadas salientes son a Keycloak para obtener claves públicas, sin datos de la persona. Ninguna herramienta acepta una URL ni un destino como argumento.

| Herramienta | Datos que salen hacia el host | Destinos permitidos |
| ----------- | ----------------------------- | ------------------- |
| `listar_tareas` | Hasta 100 tareas propias con los campos públicos y el total | Solo el host que hizo la llamada |
| `crear_tarea`, `completar_tarea`, `editar_tarea` | La tarea afectada (campos públicos) | Solo el host |
| `borrar_tarea` | El permiso temporal y su caducidad, o la confirmación con el id | Solo el host |
| Etapa 4 (`consultar_horas`, `generar_informe`…) | Campos de D1 dentro del ámbito; Dirección en agregado salvo motivo (D2); del informe, solo totales (D3) | Solo el host |

**Lo que no controla el servidor:** lo que el modelo haga después con datos ya devueltos (por ejemplo, pasarlos a una herramienta de otro servidor). Depende del host. Se reduce devolviendo lo mínimo (D1) y con la regla de uso RU-1 (`docs/amenazas.md`).

## Diagrama

El diagrama de componentes y límites de confianza está en `docs/arquitectura.md`; esta tabla detalla qué campos cruzan cada límite.
