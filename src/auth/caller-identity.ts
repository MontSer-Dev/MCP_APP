// Identidad de quien llama (Parte 7, C5; S3.5, S6): la tupla (emisor, sub) de un token ya verificado. Se
// valida con Zod antes de usarla; si no es válida, el token se rechaza. Nunca se toma de los argumentos de
// una herramienta ni de la interfaz.
import { z } from "zod";

export interface CallerIdentity {
  readonly issuer: string;
  readonly subject: string;
}

// Un subject de Keycloak es un UUID, pero otro emisor puede usar otro formato: se exige texto visible, sin
// espacios ni caracteres de control, y de longitud acotada.
const claims = z.looseObject({
  iss: z.string().min(1).max(2048),
  sub: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[\x21-\x7E]+$/),
});

export function toCallerIdentity(payload: unknown): CallerIdentity {
  const { iss, sub } = claims.parse(payload);
  return { issuer: iss, subject: sub };
}
