# Documentación del proyecto

| Carpeta o fichero | Qué contiene | Cuándo se rellena |
| ----------------- | ------------ | ----------------- |
| `plan/` | Plan V5 (fuente de verdad), copia literal | — |
| `seguridad/matriz-requisitos-v4.md` | Los 34 requisitos verificables de V4.6 con prueba negativa, evidencia, propietario y puerta | En cada parte; completa en la Parte 10 |
| `seguridad/matriz-acceso.md` | Usuario × rol × equipo × periodo × finalidad × detalle | Parte 2 y Parte 10 |
| `seguridad/asvs-parte-06.md` | Lista ASVS 4.0.3 nivel 1 de configuración, errores y registros, con estado y evidencia | Parte 6; se revisa en las Partes 8 y 9 |
| `seguridad/excepciones-auditoria.md` | Avisos de `npm audit` exceptuados temporalmente, con motivo y caducidad | Cuando se añade, renueva o borra una excepción |
| `privacidad/clasificacion-datos.md` | Cada dato con su categoría, sensibilidad y si llega al modelo | Parte 2 y Parte 10 |
| `privacidad/registro-tratamientos.md` | Registro de actividades de tratamiento | Parte 2 y Parte 10 |
| `privacidad/mapa-flujos-datos.md` | Por dónde viaja cada dato y qué límites cruza | Parte 2 y Parte 10 |
| `privacidad/matriz-proveedores.md` | Proveedores que reciben datos | Parte 2 y Parte 10 |
| `privacidad/politica-retencion.md` | Plazos de conservación y borrado | Parte 2 y Parte 10 |
| `privacidad/evaluacion-eipd.md` | Cribado inicial de la evaluación de impacto | Parte 2 y Parte 10 |
| `privacidad/telemetria.md` | Herramientas que envían datos de uso y cómo se desactiva cada una | Parte 0 (T11); se revisa en la Parte 10 |
| `privacidad/catalogos-parte-11.md` | BORRADOR de valoración de datos personales y confidenciales en clientes, subclientes, proyectos, bloques, presupuestos y textos libres; controles y decisiones pendientes del responsable | Parte 11 |
| `privacidad/horas-parte-12.md` | BORRADOR de valoración de datos personales en sesiones y horas: qué se guarda, qué ve el modelo, Dirección y el motivo auditado, qué no se reutiliza (D7) y decisiones pendientes | Parte 12 |
| `importacion-catalogos.md` | Procedimiento para Administración: importar una sola vez los catálogos desde el Excel (en seco, informe y aplicar con la huella) | Parte 11 |
| `horas-y-reparto.md` | Explicación de las sesiones, el reparto del tiempo con ejemplos calculados, el redondeo, los cambios de hora, las correcciones y las herramientas de horas | Parte 12 |
| `informe-mensual.md` | Explicación del informe mensual en Excel: hojas y columnas, por qué lleva valores y no fórmulas, neutralización de la inyección con ejemplos, alcance por rol, H8 resuelta (descarga desde el widget), política de exportaciones y lo no comprobado | Parte 13 |
| `privacidad/informe-parte-13.md` | BORRADOR de valoración de datos personales en el informe Excel: qué sale en el archivo y quién lo recibe, auditoría de cada generación y descarga, y decisiones pendientes | Parte 13 |
| `amenazas.md` | Modelo de amenazas: STRIDE, OWASP LLM y ampliaciones V3/V4, cada amenaza con parte y prueba de abuso; matriz de finalidad y sensibilidad | Parte 2; se revisa en cada parte |
| `arquitectura.md` | Componentes, límites de confianza, flujos de datos, capas, función de autorización y modelo de datos (Etapas 1 a 4) | Parte 2 |
| `auditoria-mcp-use.md` | Comportamiento verificado de mcp-use 2.12.3 (H1–H9, AUTH-003, MCP-001, MCP-004), riesgos y mitigaciones por parte | Parte 1; se repite al actualizar mcp-use |
| `adr/` | Registros de decisiones de arquitectura: ADR-001 adoptar mcp-use; ADR-002 PostgreSQL y migraciones; ADR-003 tecnología del widget; ADR-004 transporte en local | Parte 1 y siguientes |
| `ux/prueba-manual-parte-04.md` | Cómo arrancar el servidor con datos ficticios y probar `listar_tareas` y el widget en el Inspector y en Claude Desktop | Parte 4 |
| `ux/prueba-manual-parte-05.md` | Prueba manual de inyección en Claude Desktop, herramientas que ve el modelo y uso del widget solo con teclado | Parte 5 |
| `ux/prueba-manual-parte-06.md` | Controles HTTP desde Windows (Origin, Host, cabeceras) y comprobación de que Claude Desktop sigue funcionando con el servidor endurecido | Parte 6 |
| `ux/bocetos-widgets.md` | Bocetos de los widgets (lista de tareas y los de la Etapa 4) con su comportamiento y accesibilidad | Parte 2; base de las Partes 4, 5 y 12 |
| `ux/formulario-nueva-tarea.md` | El formulario único «Nueva tarea» de «Mis tareas» y «Mi trabajo»: campos obligatorios, botones y por qué hay dos copias vigiladas | Cierre de la Parte 13 |
| `ux/completar-tareas.md` | La regla «una tarea sin empezar no se completa», el botón Completar de «Mi trabajo» y cómo se comprueba | Cierre de la Parte 13 |
| `equipos.md` | Cómo asociar técnicos con su responsable (comando de administración, fuera del chat, D15), los alias y qué ve el responsable | Cierre de la Parte 13 |
| `configuracion-claude-segura.md` | Cómo configurar Claude para usar este servidor sin que un texto malicioso use otros conectores (AM-55), con una prueba de humo | Cierre de la Parte 13 |
| `identidad/arquitectura-alias.md` | Alias de técnicos (TEC-0001) e identidad por emisor y `subject` | Parte 2 y Parte 10 |

Plan V5, Parte 0: «se crean la estructura de carpetas docs/ y las plantillas vacías de los documentos V3 y V4. Su contenido se elabora en la Parte 2 (diseño) y se completa en la Parte 10, antes de usar datos reales: en las Etapas 1 a 3 los datos son ficticios».