# Excepciones de la auditoría de dependencias

La CI bloquea cualquier aviso de seguridad **alto o crítico** que publique `npm audit`. El paso «Block high and critical advisories» de `.github/workflows/ci.yml` ejecuta `node src/security/audit-gate-cli.ts`.

Hay una sola vía de escape: una excepción en `.github/audit-exceptions.json`. Solo se usa cuando el aviso **no tiene versión corregida** y bajar de versión no es aceptable.

## Reglas

- Cada excepción nombra un aviso concreto (id `GHSA-…`) y un paquete concreto. No hay comodines.
- Lleva un motivo (máximo 300 caracteres) y una fecha de caducidad (`AAAA-MM-DD`, como mucho 30 días).
- La CI falla si la excepción **ha vencido**. Así obliga a revisar si ya existe el parche.
- La CI falla si la excepción **ya no corresponde a ningún aviso**. Así obliga a borrarla.
- Si el archivo o el informe de `npm audit` no se pueden leer o validar, la CI falla.
- Añadir, ampliar o renovar una excepción requiere la aprobación del responsable del proyecto y una entrada en el log de la parte.

## Excepciones vigentes

Ninguna.

## Excepciones retiradas

| Aviso | Paquete | Vigencia | Motivo de la retirada |
| ----- | ------- | -------- | --------------------- |
| [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) | `picomatch` | 2026-11-18 a 2026-11-21 | GitHub retiró el aviso el 2026-11-18 («Withdrawn Advisory»). `npm audit` dejó de mostrarlo y la CI marcó la excepción como sin uso (`UNUSED`). Se borró en la T13 de la Parte 0. |

## Cuando caduque una excepción

1. Comprobar si existe ya una versión corregida (`npm view <paquete> versions`).
2. Si existe: actualizar la dependencia que la arrastra, con versión exacta y permiso del responsable, y borrar la excepción.
3. Si no existe: el responsable decide si la renueva por otros 30 días, con su entrada en el log.

## Excepciones del análisis de la imagen con Trivy (Parte 8, B3)

La CI construye la imagen de producción y la analiza con Trivy (job `image`): falla con cualquier vulnerabilidad alta o crítica. Las únicas excepciones están en `.trivyignore.yaml`, con las mismas reglas que las de `npm audit`:

- solo vulnerabilidades sin parche publicado, revisadas a mano;
- cada una con su justificación (`statement`) y su fecha de caducidad (`expired_at`); al caducar, la CI vuelve a fallar si la vulnerabilidad sigue ahí;
- añadir, prorrogar o quitar una excepción es un cambio de la CI y requiere la revisión del responsable.

| CVE | Paquete | Por qué se acepta | Caduca |
|---|---|---|---|
| CVE-2026-107494 | `libssl3t64` 3.5.9 (Debian 13) | DoS en QUIC, sin parche. Node no enlaza esta libssl (lleva su propio OpenSSL) y el servidor no usa QUIC | 2026-12-23 |
| CVE-2026-124709 | `libssl3t64` 3.5.9 (Debian 13) | Ídem | 2026-12-23 |

Las excepciones están limitadas a su paquete (`purls: pkg:deb/debian/libssl3t64`): el mismo CVE en otro paquete no queda exceptuado (comprobado con un control, L15).

**Límite conocido: Trivy no ve el binario de Node.** En la imagen distroless, Node no viene como paquete de Debian ni de npm, así que Trivy no lo analiza, ni tampoco el OpenSSL que lleva dentro (aviso ADV-B3a del verificador de la PR B). Las vulnerabilidades de Node se vigilan a mano:

- revisar las notas de seguridad de Node (`nodejs.org/en/blog/vulnerability`) cuando se publiquen, y en todo caso cada mes, junto con la revisión de mcp-use (Parte 9, mantenimiento);
- si afectan a Node 26, actualizar el digest de la imagen distroless y la versión de `.nvmrc`, reconstruir y comprobar que `process.version` es la nueva.

Cuando Debian publique el parche: reconstruir la imagen (la imagen base distroless se actualiza fijando su nuevo digest en el `Dockerfile`), comprobar que Trivy ya no las detecta y quitar las excepciones.
