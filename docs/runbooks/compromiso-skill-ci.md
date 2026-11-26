# Runbook: compromiso de skill o CI

Refuerzo V3 del plan: «procedimiento de incidentes para [...] compromiso de skill/CI». Gravedad orientativa: G2; G1 si hay indicios de acceso a secretos o de código malicioso en `main`. Decide: el responsable del proyecto. Convenciones de los comandos: [README](README.md).

## Alcance

Cualquier pieza de la cadena de suministro del desarrollo:

- **Skills del proyecto** (`.claude/skills/cerrar-parte`, `.claude/skills/revision-seguridad`) y skills, plugins o servidores MCP del asistente instalados por el responsable.
- **Configuración del asistente y del contenedor de desarrollo:** `.claude/`, `.devcontainer/` (incluida la lista del cortafuegos, `.devcontainer/firewall/init-firewall.sh`) y la configuración gestionada (`.devcontainer/claude/managed-settings.json`). Son configuración de seguridad (CLAUDE.md).
- **CI:** `.github/workflows/ci.yml` y las acciones que usa.
- **Dependencias:** paquetes de npm (`package.json`, `package-lock.json`) e imágenes de contenedor.

## Controles que existen hoy

- Acciones de la CI fijadas por SHA de commit, token de solo lectura (`contents: read`), sin credenciales guardadas (`persist-credentials: false`) y sin acciones de terceros para los analizadores.
- `gitleaks` descargado con suma SHA-256 comprobada; Semgrep y Trivy desde imágenes fijadas por digest.
- Versiones exactas en `package.json` (sin `^` ni `~`) e instalación con `npm ci` desde el fichero de bloqueo.
- Imágenes de la producción local fijadas por digest (`deploy/docker-compose.yml`).
- El contenedor de desarrollo no ve el fichero de secretos de la producción local ni las copias (están fuera del repositorio), y tiene cortafuegos con lista de destinos permitidos.
- Los commits se hacen solo dentro del contenedor, con los hooks; nunca `--no-verify`.
- El push y las PR los hace el responsable desde Windows.

## Síntomas y detección

- Cambios que nadie pidió en `.claude/`, `.devcontainer/`, `.github/`, `package.json` o `package-lock.json`:
  ```
  git log --stat -20 -- .claude .devcontainer .github package.json package-lock.json
  git status --short -- .claude .devcontainer .github package.json package-lock.json
  ```
- Una skill o un servidor MCP pide ejecutar comandos, instalar algo, leer ficheros `.env*` o salir a Internet sin relación con la tarea.
- El cortafuegos del contenedor bloquea destinos inesperados.
- La CI se comporta de forma rara: pasos nuevos, tiempos anómalos, fallos de `gitleaks`, Semgrep o Trivy.
- **Pendiente (B2):** Dependabot semanal avisará de dependencias vulnerables.

## Impacto

Un componente comprometido actúa con los permisos de quien lo ejecuta: en el contenedor, el código del repositorio y lo que permita el cortafuegos; en la CI, un token de solo lectura. Puede introducir código malicioso en una rama o intentar sacar secretos.

## Contención

1. Detener la sesión del asistente y no aceptar más acciones suyas.
2. Parar el contenedor de desarrollo:
   ```
   docker compose -f .devcontainer/docker-compose.yml down
   ```
3. Retirar la skill, el plugin o el servidor MCP sospechoso de la configuración del asistente (lo hace el responsable; cualquier cambio en `.claude/` requiere su aprobación).
4. Si la sospecha está en la CI: desactivar GitHub Actions en el repositorio desde la web (Settings, Actions) y no fusionar ninguna PR hasta revisar.
5. Tratar como expuesto todo secreto que el componente pudiera alcanzar (por ejemplo, credenciales de GitHub del equipo, memoria persistente) y seguir [Secreto filtrado](secreto-filtrado.md). La producción local no se ve desde el contenedor, pero sí desde Windows.

## Erradicación

1. Identificar el último commit sano de los ficheros afectados y revisar el diff completo con el responsable (`git diff <COMMIT_SANO> -- <RUTAS>`).
2. Volver a la versión sana con un commit normal, nunca con operaciones destructivas sin aprobación.
3. Dependencias: fijar una versión sana exacta, regenerar el fichero de bloqueo en un contenedor limpio y revisar el diff del fichero de bloqueo.
4. Reconstruir el contenedor de desarrollo y, si una imagen estuvo implicada, la imagen de producción (`dc build app`).
5. Revisar las ramas y PR abiertas en el periodo sospechoso.

## Recuperación

1. Reactivar GitHub Actions y comprobar que la CI pasa en verde en el commit sano (calidad, `gitleaks`, imagen con Trivy y Semgrep).
2. Levantar de nuevo el contenedor de desarrollo y abrir una sesión limpia del asistente.

## Verificación

- `git log` y `git status` de las rutas de «Síntomas» sin cambios sin explicar.
- La CI en verde en el commit sano.
- Snyk sin problemas nuevos en el código afectado (reglas de seguridad del responsable).
- Las skills restantes revisadas como suministro de software (CLAUDE.md, «Seguridad de la IA»).

## Comunicación y registro

- Registro en el `## Log` de la parte (formato en el [README](README.md)): componente, versión, periodo, acciones y secretos rotados (por su nombre, nunca el valor).
- Si el componente es público (paquete, acción, skill): el responsable valora avisar a sus mantenedores.

## Lecciones

- Toda dependencia, skill, workflow y archivo de reglas nuevo se revisa antes de entrar, con versiones fijadas.
- Los cambios en permisos, esquemas de herramientas, CLAUDE.md, skills y CI requieren revisión humana y pruebas de regresión.

## Pendiente

- **B2 de la Parte 9:** Dependabot semanal, revisión mensual de mcp-use y de la especificación MCP, caché de Trivy.
- **B1 de la Parte 9:** las alertas no cubren la cadena de suministro; la detección es por revisión, CI y avisos.

## Ensayo

No ensayado todavía.
