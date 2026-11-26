// Contratos Zod de las herramientas de sesiones (Parte 12, T8; S4, S6.1, S8). Todos los objetos son estrictos:
// un campo desconocido invalida el mensaje. Ninguna entrada admite una hora de inicio o de fin al iniciar o
// parar (la hora es siempre la del servidor), ni un propietario o `tecnico_id` (la identidad sale del contexto
// autenticado). Los identificadores los genera el servidor con randomUUID(): UUID v4.
import { z } from "zod";
import type { AuditLog } from "../domain/audit-log.ts";
import type { SessionService } from "../domain/sessions/session-service.ts";
import type { InternalLog } from "../observability/internal-log.ts";
import type { CurrentActor } from "./tool-scopes.ts";

// Lo que necesitan las herramientas de sesiones: el servicio del dominio (que pregunta a la función de
// autorización), la identidad y el rol del contexto del servidor, la auditoría de las escrituras y, para la
// marca de revisión, el reloj del servidor.
export interface SessionToolDeps {
  readonly sessionService: SessionService;
  readonly currentActor: CurrentActor;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
  readonly now?: () => Date;
}

// Sesión tal como sale hacia el modelo y el widget: sin propietario ni nombres (D1). Los instantes van en ISO
// UTC; `revisar` es la marca de más de 10 horas (S6.7), calculada en el servidor.
export const sesionPublica = z.strictObject({
  id: z.uuidv4(),
  tarea_id: z.uuidv4(),
  inicio: z.iso.datetime(),
  fin: z.iso.datetime().nullable(),
  en_marcha: z.boolean(),
  revisar: z.boolean(),
});

// iniciar_tarea y parar_tarea: solo la tarea. Sin hora, sin propietario.
export const iniciarTareaEntrada = z.strictObject({ tarea_id: z.uuidv4() });
export const iniciarTareaSalida = z.strictObject({ sesion: sesionPublica });

export const pararTareaEntrada = z.strictObject({ tarea_id: z.uuidv4() });
export const pararTareaSalida = z.strictObject({ sesion: sesionPublica });

// corregir_sesion: inicio y/o fin nuevos, en ISO UTC (acabado en Z); al menos uno.
export const corregirSesionEntrada = z
  .strictObject({
    sesion_id: z.uuidv4(),
    inicio: z.iso.datetime().optional(),
    fin: z.iso.datetime().optional(),
  })
  .refine((datos) => datos.inicio !== undefined || datos.fin !== undefined, {
    message: "Indica el inicio o el fin nuevo.",
  });
export const corregirSesionSalida = z.strictObject({ sesion: sesionPublica });

export const anularSesionEntrada = z.strictObject({ sesion_id: z.uuidv4() });
export const anularSesionSalida = z.strictObject({
  anulada: z.literal(true),
  sesion_id: z.uuidv4(),
});
