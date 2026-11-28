// Contratos Zod de las herramientas de lectura de horas (Parte 12; S4, S6.11, S7, S8): consultar_horas,
// mi_trabajo y mi_equipo. Todos los objetos son estrictos: un campo desconocido invalida el mensaje. Ninguna
// entrada lleva propietario, alias ni `tecnico_id` (la identidad sale del contexto autenticado del servidor).
// Ninguna salida lleva nombres de técnico, `tecnico_id` ni `subject`: solo alias (D5), horas y vínculos del
// catálogo (D1). Los identificadores los genera el servidor con randomUUID(): UUID v4.
//
// La hora que ve el modelo o la App es orientativa (hora de Madrid): la válida es siempre la del servidor.
import { z } from "zod";
import type { AuditLog } from "../domain/audit-log.ts";
import type { HoursService } from "../domain/hours/hours-service.ts";
import type { TaskService } from "../domain/task-service.ts";
import type { InternalLog } from "../observability/internal-log.ts";
import type { CurrentActor } from "./tool-scopes.ts";

// Lo que necesitan las tres herramientas: los servicios del dominio (que preguntan a la función de
// autorización), la identidad y el rol del contexto del servidor y el reloj del servidor. `audit` e
// `internalLog` se aceptan por uniformidad con las demás herramientas: son lecturas y no auditan por sí mismas;
// la consulta de detalle de Dirección la audita el servicio de horas con el motivo (D2).
// Nombres que acompañan a los identificadores en las consultas de horas (cierre de la Parte 13; D1). Los ids que se
// piden salen de filas que el servicio de horas ya autorizó para el rol; este puerto solo les pone nombre. Todo lo que
// devuelve es texto no fiable (lo escribe la gente): quien lo use debe sanearlo y marcarlo como dato.
export type CatalogNameKind = "cliente" | "subcliente" | "proyecto" | "bloque";

export interface NameLookup {
  taskTitles(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
  catalogNames(kind: CatalogNameKind, ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
  budgetNumbers(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface HoursToolDeps {
  readonly hoursService: HoursService;
  readonly taskService: TaskService;
  readonly names: NameLookup;
  readonly currentActor: CurrentActor;
  readonly audit: AuditLog;
  readonly internalLog?: InternalLog;
  readonly now?: () => Date;
}

// Tope de tareas abiertas que devuelve mi_trabajo (el mismo del servicio de tareas).
export const MAX_TAREAS_MI_TRABAJO = 100;
// Máximo de caracteres del motivo de Dirección (D2); coincide con el del dominio.
export const MAX_MOTIVO = 500;

// Día de calendario «AAAA-MM-DD» (hora de Madrid) que de verdad existe.
const dia = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD.")
  .refine((valor) => new Date(`${valor}T00:00:00Z`).toISOString().startsWith(valor), {
    message: "La fecha no existe.",
  });

// Horas con dos decimales, nunca negativas.
const horas = z.number().min(0);
const alias = z.string().regex(/^TEC-\S{4,}$/);

export const consultarHorasEntrada = z.strictObject({
  desde: dia,
  hasta: dia,
  cliente_id: z.uuidv4().optional(),
  proyecto_id: z.uuidv4().optional(),
  presupuesto_id: z.uuidv4().optional(),
  // Solo lo usa Dirección para pedir el detalle por técnico; queda auditado con este texto.
  motivo: z.string().trim().min(1).max(MAX_MOTIVO).optional(),
});

// Texto no fiable (lo escribe la gente), ya saneado: una línea, sin invisibles y de como mucho 120 caracteres. null si no
// se pudo resolver. El widget lo escapa y el texto para el modelo lo delimita como dato.
const nombre = z.string().max(120).nullable();

const filaDeHoras = z.strictObject({
  alias,
  tarea_id: z.uuidv4(),
  tarea_titulo: nombre,
  cliente_id: z.uuidv4().nullable(),
  cliente_nombre: nombre,
  subcliente_id: z.uuidv4().nullable(),
  subcliente_nombre: nombre,
  proyecto_id: z.uuidv4().nullable(),
  proyecto_nombre: nombre,
  bloque_id: z.uuidv4().nullable(),
  bloque_nombre: nombre,
  presupuesto_id: z.uuidv4().nullable(),
  presupuesto_numero: nombre,
  // true si algún texto de la fila parece una instrucción (pista para el modelo; el texto sale igualmente como dato).
  contenido_sospechoso: z.boolean(),
  horas_imputadas: horas,
  horas_reales: horas,
});

const horasPorCliente = z.strictObject({
  cliente_id: z.uuidv4().nullable(),
  cliente_nombre: nombre,
  horas_imputadas: horas,
});

export const consultarHorasSalida = z.discriminatedUnion("tipo", [
  z.strictObject({
    tipo: z.literal("detalle"),
    filas: z.array(filaDeHoras),
    total_horas_imputadas: horas,
    total_horas_reales: horas,
  }),
  z.strictObject({
    tipo: z.literal("resumen"),
    por_cliente: z.array(horasPorCliente),
    horas_sin_presupuesto: horas,
    total_horas_imputadas: horas,
  }),
]);

// mi_trabajo: sin entrada. Todo lo que necesita el widget «Mi trabajo» en una sola llamada.
export const miTrabajoEntrada = z.strictObject({});

const cronometro = z.strictObject({
  sesion_id: z.uuidv4(),
  tarea_id: z.uuidv4(),
  // Texto no fiable escrito por el usuario: el widget debe escaparlo.
  titulo: z.string(),
  inicio: z.iso.datetime(),
  // «AAAA-MM-DD HH:mm» en Europe/Madrid, solo para mostrar.
  inicio_local: z.string(),
  // Más de 10 horas abierta (S2): hay que revisarla.
  revisar: z.boolean(),
});

const tareaAbierta = z.strictObject({
  id: z.uuidv4(),
  titulo: z.string(),
  cliente_id: z.uuidv4().nullable(),
  // Si ya se ha empezado alguna vez (sesión cerrada o en marcha, no anulada): una tarea sin empezar no se puede
  // completar (cierre de la Parte 13).
  empezada: z.boolean(),
});

export const miTrabajoSalida = z.strictObject({
  // Día de Madrid al que se refiere `total_imputado_hoy`.
  dia,
  cronometros: z.array(cronometro).max(2),
  tareas: z.array(tareaAbierta).max(MAX_TAREAS_MI_TRABAJO),
  // Total de tareas abiertas del técnico; mayor que `tareas.length` si se recortó al tope.
  tareas_total: z.number().int().min(0),
  total_imputado_hoy: horas,
});

// mi_equipo: la semana del lunes indicado; por defecto, la semana actual de Madrid. Solo lectura.
export const miEquipoEntrada = z.strictObject({ lunes: dia.optional() });

export const miEquipoSalida = z.strictObject({
  desde: dia,
  hasta: dia,
  total_horas_imputadas: horas,
  por_alias: z.array(z.strictObject({ alias, horas_imputadas: horas })),
  por_cliente: z.array(horasPorCliente),
  horas_sin_presupuesto: horas,
  avisos_mas_de_10h: z.array(
    z.strictObject({
      alias,
      tarea_id: z.uuidv4(),
      tarea_titulo: nombre,
      contenido_sospechoso: z.boolean(),
      horas_abierta: horas,
    }),
  ),
});

// Formas exactas de la salida (las usa el agente de los widgets).
export type ConsultarHorasSalida = z.infer<typeof consultarHorasSalida>;
export type MiTrabajoSalida = z.infer<typeof miTrabajoSalida>;
export type MiTrabajoCronometro = MiTrabajoSalida["cronometros"][number];
export type MiTrabajoTarea = MiTrabajoSalida["tareas"][number];
export type MiEquipoSalida = z.infer<typeof miEquipoSalida>;
