# Runbook: filtración en informes

Refuerzo V3 del plan: «procedimiento de incidentes para [...] filtración en informes». Gravedad orientativa: G3 con datos sintéticos; G1 con datos personales reales o secretos. Decide: el responsable del proyecto. Convenciones de los comandos: [README](README.md).

## Alcance

Un documento generado o compartido que contiene datos personales, secretos o datos de otra persona:

- **Hoy:** informes de ZAP (fuera del repositorio, en `C:\mcp-app-pruebas\zap`, según `scripts/pruebas/zap-api.sh`), evidencias del laboratorio, documentación de `docs/`, descripciones de PR, registros exportados para un incidente, la memoria persistente (Engram) y las copias de seguridad.
- **Etapa 4 (Parte 13):** el informe mensual en Excel (`generar_informe`), que incluye el nombre visible junto al alias (D3), se descarga por un enlace firmado y no pasa por el modelo. **Pendiente:** este runbook se completará cuando exista.

## Controles que existen hoy

- `.gitignore` excluye `reports/`, `*.xlsx`, `*.xls`, volcados y copias, `.env*` y registros.
- Pruebas de datos sintéticos en el repositorio (`test/privacy/repository-synthetic-data.test.ts`, con el detector de `src/privacy/real-data-detector.ts`: correos, DNI, NIE, IBAN, teléfonos y tarjetas).
- `gitleaks` (historial completo) y Semgrep con `p/secrets` en la CI.
- La auditoría no guarda títulos, descripciones, argumentos ni tokens (`migrations/app/003-create-audit-events.sql`); el registro interno no escribe contenido de tareas ni tokens.

## Síntomas y detección

- Un nombre, correo, `tecnico_id`, `subject`, token o contraseña en un documento, informe, captura o PR.
- Fallo de la prueba de datos sintéticos, de `gitleaks` o de Semgrep.
- Aviso de quien recibió el documento.

## Impacto

Depende de lo expuesto y de a quién llegó: un documento del repositorio es visible para quien tenga acceso a él (y para todo el mundo si el repositorio es público); un informe local, solo para quien tenga acceso al equipo.

## Contención

1. Retirar el documento de donde se publicó: editar la descripción de la PR o del comentario en GitHub (web), borrar el fichero compartido, pedir a quien lo recibió que lo elimine.
2. Si contiene un **secreto o un token**: rotarlo ya ([Secreto filtrado](secreto-filtrado.md), [Token comprometido](token-comprometido.md)).
3. Si está en la memoria persistente: borrar la observación desde Engram (lo hace el responsable o el asistente a petición expresa).
4. No reenviar el documento para «enseñar» el problema: se describe en el registro sin copiar su contenido.

## Erradicación

1. Corregir el documento con datos sintéticos o alias.
2. Si llegó a un commit: retirarlo con un commit normal. Reescribir el historial es destructivo: solo lo decide y lo hace el responsable ([Secreto filtrado](secreto-filtrado.md), «Secreto en el repositorio»).
3. Encontrar el origen: ¿una herramienta que genera informes con más campos de los necesarios? ¿una evidencia copiada sin revisar? Si es código, prueba que falle primero (TDD).
4. Si el detector no lo vio, ampliar `src/privacy/real-data-detector.ts` con su prueba.

## Recuperación

Publicar de nuevo la versión corregida del documento, si hace falta.

## Verificación

- La prueba de datos sintéticos, `gitleaks` y Semgrep pasan.
- Buscar en el repositorio el patrón del dato expuesto (por ejemplo, el dominio de un correo) sin escribir el dato completo en la búsqueda: `git grep -n -i '<PATRÓN>'`.

## Comunicación y registro

- Registro en el `## Log` de la parte (formato en el [README](README.md)): qué tipo de dato, dónde estuvo, cuánto tiempo y quién pudo verlo; nunca el dato.
- Con datos personales reales: el responsable valora las notificaciones de los artículos 33 y 34 del RGPD.

## Lecciones

- Revisar la plantilla de PR (`.github/pull_request_template.md`) y las guías de evidencias para que recuerden usar solo datos sintéticos.
- Cada filtración por código termina con una prueba.

## Pendiente

- **Parte 13:** informe mensual en Excel (entrega por enlace firmado, inyección de fórmulas, alcance por rol). Se añadirán aquí sus síntomas, contención y verificación.
- **C2 de la Parte 9:** guía de evidencias del laboratorio sin datos personales.

## Ensayo

No ensayado todavía.
