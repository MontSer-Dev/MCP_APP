// Contratos Zod de las herramientas de sesiones (Parte 12, T8; S4, S6.1, S8). Todos los objetos son estrictos:
// un campo desconocido invalida el mensaje. Ninguna entrada admite una hora de inicio o de fin al iniciar o
// parar (la hora es siempre la del servidor), ni un propietario o `tecnico_id` (la identidad sale del contexto
// autenticado). Los identificadores los genera el servidor con randomUUID(): UUID v4.
import { z } from "zod";
import type { AuditLog } from "../domain/audit-log.ts";
import type { DeletePermits } from "../security/delete-permits.ts";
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

// anular_sesion, solo App y en dos pasos (como borrar_tarea; CLAUDE.md: confirmación humana en interfaz confiable
// para los borrados). Primer paso, sin `confirmacion`: el servidor comprueba con la política que se puede anular
// y emite un permiso de un solo uso. Segundo paso, con el permiso: se anula. Ningún booleano «confirmado» se
// acepta: no prueba intención. El permiso es opaco, en base64url, de al menos 256 bits (43 caracteres).
const permisoDeBorrado = z.string().regex(/^[A-Za-z0-9_-]{43,128}$/);

export const anularSesionEntrada = z.strictObject({
  sesion_id: z.uuidv4(),
  confirmacion: permisoDeBorrado.optional(),
});
export const anularSesionSalida = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("confirmacion_requerida"),
    confirmacion: permisoDeBorrado,
    caduca_en: z.iso.datetime(),
  }),
  z.strictObject({ status: z.literal("anulada"), sesion_id: z.uuidv4() }),
]);

// anular_sesion, además, emite y gasta el permiso de un solo uso del borrado: el mismo almacén que borrar_tarea y
// gestionar_presupuestos (el orquestador pasa el `deletePermits` compartido); el tipo de recurso «sesion» forma
// parte de aquello a lo que queda ligado el permiso.
export interface CancelSessionDeps extends SessionToolDeps {
  readonly permits: DeletePermits;
}
