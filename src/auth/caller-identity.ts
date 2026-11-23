// Identidad de quien llama (Parte 7, C5; S3.5, S6): la tupla (emisor, sub) de un token ya verificado. Se
// valida con Zod antes de usarla; si no es válida, el token se rechaza. Nunca se toma de los argumentos de
// una herramienta ni de la interfaz. Si el token trae la sesión de Keycloak (`sid`), se incluye (C9, D-5):
// liga el permiso de borrado a la sesión que lo pidió. No forma parte de la identidad (no cambia el
// identificador interno).
import { z } from "zod";

export interface CallerIdentity {
  readonly issuer: string;
  readonly subject: string;
  readonly session?: string;
}

// Un subject de Keycloak es un UUID, pero otro emisor puede usar otro formato: se exige texto visible, sin
// espacios ni caracteres de control, y de longitud acotada. Lo mismo para la sesión.
const visibleText = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x21-\x7E]+$/);

const claims = z.looseObject({
  iss: z.string().min(1).max(2048),
  sub: visibleText,
  sid: visibleText.optional(),
});

export function toCallerIdentity(payload: unknown): CallerIdentity {
  const { iss, sub, sid } = claims.parse(payload);
  return sid === undefined
    ? { issuer: iss, subject: sub }
    : { issuer: iss, subject: sub, session: sid };
}
