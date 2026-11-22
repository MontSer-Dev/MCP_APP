// Identidad del usuario en local (Parte 4, S3; decisión D-3): un valor fijo de configuración, nunca un
// argumento de herramienta. En la Etapa 3 (Parte 7) la sustituye la identidad del token verificado.
// Sin valor válido se deniega: no hay identidad por defecto, y el mensaje no repite lo configurado.
import { z } from "zod";

const subject = z.uuid();

export function localSubject(env: Readonly<Record<string, string | undefined>>): string {
  const resultado = subject.safeParse(env.LOCAL_OWNER_ID);
  if (!resultado.success) throw new Error("El servidor no está configurado.");
  return resultado.data;
}
