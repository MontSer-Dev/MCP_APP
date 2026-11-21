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
