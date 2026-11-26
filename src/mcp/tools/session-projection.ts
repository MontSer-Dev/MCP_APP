// Proyección de una sesión hacia el modelo y el widget (Parte 12, T8; D1): solo los campos autorizados. Nunca
// el propietario, ni nombres, ni fechas internas de creación o borrado. La marca de revisión (más de 10 horas,
// S6.7) se calcula aquí con el reloj del servidor, que llega como argumento.
import type { WorkSession } from "../../domain/sessions/session.ts";
import { needsReview } from "../../domain/time/session-review.ts";
import { formatMadrid } from "../../domain/time/madrid-time.ts";
import type { z } from "zod";
import type { sesionPublica } from "../session-contracts.ts";

export type SesionPublica = z.infer<typeof sesionPublica>;

export function toPublicSession(session: WorkSession, now: Date): SesionPublica {
  return {
    id: session.id,
    tarea_id: session.taskId,
    inicio: session.startedAt.toISOString(),
    fin: session.endedAt === null ? null : session.endedAt.toISOString(),
    en_marcha: session.endedAt === null,
    revisar: needsReview({ start: session.startedAt, end: session.endedAt }, now),
  };
}

// Resumen para el modelo: solo hora de Madrid (orientativa) y estado; nada escrito por el usuario.
export function describeSession(sesion: SesionPublica): string {
  const inicio = formatMadrid(new Date(sesion.inicio));
  const tramo =
    sesion.fin === null
      ? `en marcha desde ${inicio}`
      : `de ${inicio} a ${formatMadrid(new Date(sesion.fin))}`;
  return `Sesión ${tramo} (hora de Madrid, orientativa).${sesion.revisar ? " Pendiente de revisión: dura más de 10 horas." : ""}`;
}
