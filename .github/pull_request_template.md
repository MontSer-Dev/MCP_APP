## Qué cambia

- Tarea y especificaciones (documento ODD): `odd/tasks/parte-NN-….md`, T…, S…
- Resumen:

## Pruebas

- [ ] La prueba nueva falló primero (rojo visto) y después pasó (verde).
- [ ] `npm test`, `npm run lint`, `npm run typecheck` y `npm run format:check` terminan en limpio.
- [ ] Hay una prueba negativa por cada regla nueva (lo que debe rechazarse, se rechaza).
- [ ] Solo datos sintéticos en pruebas, ejemplos y capturas.

## Seguridad (CLAUDE.md)

- [ ] La identidad sale solo del contexto autenticado del servidor, nunca de argumentos ni de la interfaz.
- [ ] Toda lectura o escritura pasa por la función de autorización; no hay comprobaciones de permisos fuera de ella.
- [ ] Toda entrada se valida con Zod (tipos, longitudes, valores permitidos).
- [ ] Todo texto mostrado en el widget se escapa; no se inyecta HTML sin sanear.
- [ ] El contenido de las tareas se trata como dato no fiable.
- [ ] Errores hacia fuera genéricos; el detalle solo en registros internos, sin datos sensibles.
- [ ] Al modelo solo llegan los campos autorizados (D1); en el chat solo el alias del técnico (D5): nunca nombres, `tecnico_id`, `subject` ni tokens.
- [ ] Sin secretos en código, mensajes ni registros (gitleaks limpio).
- [ ] Sin dependencias nuevas, o aprobadas y con versión exacta.
- [ ] Si toca permisos, esquemas de herramientas, CLAUDE.md, skills, `.devcontainer/` o CI: revisión humana y pruebas de regresión.

## UX

- [ ] Mensajes claros para la persona usuaria, sin detalles técnicos internos.
- [ ] El widget es usable con teclado y tiene textos alternativos y etiquetas.
- [ ] Las acciones irreversibles piden confirmación en una interfaz confiable.
- [ ] El widget recuerda no poner datos personales de terceros en la descripción de una tarea.

## Antes de fusionar

- [ ] **CI / quality** y **CI / semgrep** en verde (protección de proceso, D-5: `main` no está protegida en GitHub).
- [ ] Revisión de Gentle-AI aprobada, si la pidió; `/code-review` ejecutado si el cambio no es solo documentación.
- [ ] Línea de riesgo: `Risk: none` o `Risk: item N (motivo)`.
