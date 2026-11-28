// Proyección de las horas hacia el modelo y el widget (Parte 12; S4, S7, S8, D1). Cada función construye la
// salida pública con un esquema estricto: lo que no está en el esquema no sale. Nunca nombres de técnico,
// `tecnico_id` ni `subject`: el servicio de horas ya solo entrega alias. Los títulos de tareas son texto no
// fiable: en el texto para el modelo van delimitados con `asData` y, en los datos estructurados, tal cual
// (el widget los escapa), igual que listar_tareas.
import type { HoursResult, MyDay, TeamWeek } from "../../domain/hours/hours-types.ts";
import type { Task } from "../../domain/task.ts";
import { formatMadrid, madridDay } from "../../domain/time/madrid-time.ts";
import { needsReview } from "../../domain/time/session-review.ts";
import {
  consultarHorasSalida,
  type ConsultarHorasSalida,
  MAX_TAREAS_MI_TRABAJO,
  miEquipoSalida,
  type MiEquipoSalida,
  miTrabajoSalida,
  type MiTrabajoSalida,
} from "../hours-contracts.ts";
import { asData, AVISO_DE_DATOS } from "../untrusted-text.ts";

export const AVISO_DE_HORA =
  "La hora que se muestra es orientativa (hora de Madrid); la válida es la del servidor.";

const h = (horas: number): string => `${String(horas)} h`;
const clienteDe = (id: string | null): string => (id === null ? "sin cliente" : `cliente ${id}`);

export function toHoursOutput(resultado: HoursResult): ConsultarHorasSalida {
  if (resultado.kind === "summary") {
    return consultarHorasSalida.parse({
      tipo: "resumen",
      por_cliente: resultado.byClient.map((c) => ({
        cliente_id: c.clientId,
        horas_imputadas: c.imputedHours,
      })),
      horas_sin_presupuesto: resultado.withoutBudgetHours,
      total_horas_imputadas: resultado.totalImputedHours,
    });
  }
  return consultarHorasSalida.parse({
    tipo: "detalle",
    filas: resultado.rows.map((f) => ({
      alias: f.alias,
      tarea_id: f.taskId,
      cliente_id: f.clientId,
      subcliente_id: f.subclientId,
      proyecto_id: f.projectId,
      bloque_id: f.blockId,
      presupuesto_id: f.budgetId,
      horas_imputadas: f.imputedHours,
      horas_reales: f.realHours,
    })),
    total_horas_imputadas: resultado.totalImputedHours,
    total_horas_reales: resultado.totalRealHours,
  });
}

export function describeHours(salida: ConsultarHorasSalida, desde: string, hasta: string): string {
  const cabecera = `Horas del ${desde} al ${hasta} (días de Madrid).`;
  if (salida.tipo === "resumen") {
    return [
      cabecera,
      `Resumen sin detalle por técnico: ${h(salida.total_horas_imputadas)} imputadas; ` +
        `${h(salida.horas_sin_presupuesto)} sin presupuesto.`,
      ...salida.por_cliente.map((c) => `- ${clienteDe(c.cliente_id)}: ${h(c.horas_imputadas)}`),
    ].join("\n");
  }
  return [
    cabecera,
    `Total: ${h(salida.total_horas_imputadas)} imputadas, ${h(salida.total_horas_reales)} reales.`,
    ...salida.filas.map(
      (f) =>
        `- ${f.alias}: tarea ${f.tarea_id} (${clienteDe(f.cliente_id)}` +
        `${f.presupuesto_id === null ? ", sin presupuesto" : `, presupuesto ${f.presupuesto_id}`}): ` +
        `${h(f.horas_imputadas)} imputadas, ${h(f.horas_reales)} reales`,
    ),
  ].join("\n");
}

export interface MyWorkInput {
  readonly day: MyDay;
  // Tareas abiertas del técnico (cualquier orden) y su total.
  readonly openTasks: readonly Task[];
  readonly openTotal: number;
  // Título de cada tarea en marcha, por id de tarea.
  readonly runningTitles: ReadonlyMap<string, string>;
  // Ids de las tareas abiertas que ya se han empezado alguna vez.
  readonly startedTaskIds: ReadonlySet<string>;
  readonly now: Date;
}

export function toMyWorkOutput(input: MyWorkInput): MiTrabajoSalida {
  const { day, now } = input;
  const recientes = [...input.openTasks]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, MAX_TAREAS_MI_TRABAJO);
  return miTrabajoSalida.parse({
    dia: day.day,
    cronometros: day.running.map((r) => {
      const inicio = new Date(r.startedAt);
      return {
        sesion_id: r.sessionId,
        tarea_id: r.taskId,
        titulo: input.runningTitles.get(r.taskId) ?? "",
        inicio: r.startedAt,
        inicio_local: formatMadrid(inicio),
        revisar: needsReview({ start: inicio, end: null }, now),
      };
    }),
    tareas: recientes.map((t) => ({
      id: t.id,
      titulo: t.title,
      cliente_id: t.clientId ?? null,
      empezada: input.startedTaskIds.has(t.id),
    })),
    tareas_total: input.openTotal,
    total_imputado_hoy: day.totalImputedHours,
  });
}

export function describeMyWork(salida: MiTrabajoSalida): string {
  const lineasCronometros = salida.cronometros.map(
    (c) =>
      `- ${asData(c.titulo)} desde ${c.inicio_local}${c.revisar ? " (REVISAR: más de 10 h abierta)" : ""}` +
      `; tarea ${c.tarea_id}; sesión ${c.sesion_id}`,
  );
  const lineasTareas = salida.tareas.map((t) => `- ${asData(t.titulo)} (id ${t.id})`);
  const aviso =
    salida.tareas.length < salida.tareas_total
      ? [`Se muestran ${String(salida.tareas.length)} de ${String(salida.tareas_total)}.`]
      : [];
  const hayTitulos = salida.cronometros.length + salida.tareas.length > 0;
  return [
    `Mi trabajo, hoy ${salida.dia}. ${AVISO_DE_HORA}`,
    `Total imputado hoy: ${h(salida.total_imputado_hoy)}.`,
    `Cronómetros en marcha: ${String(salida.cronometros.length)}.`,
    ...lineasCronometros,
    `Tareas abiertas: ${String(salida.tareas_total)}.`,
    ...aviso,
    ...(hayTitulos ? [AVISO_DE_DATOS] : []),
    ...lineasTareas,
  ].join("\n");
}

export function toTeamOutput(week: TeamWeek): MiEquipoSalida {
  return miEquipoSalida.parse({
    desde: week.from,
    hasta: week.to,
    total_horas_imputadas: week.totalImputedHours,
    por_alias: week.byAlias.map((a) => ({ alias: a.alias, horas_imputadas: a.imputedHours })),
    por_cliente: week.byClient.map((c) => ({
      cliente_id: c.clientId,
      horas_imputadas: c.imputedHours,
    })),
    horas_sin_presupuesto: week.withoutBudgetHours,
    avisos_mas_de_10h: week.openOver10h.map((a) => ({
      alias: a.alias,
      tarea_id: a.taskId,
      horas_abierta: a.openHours,
    })),
  });
}

export function describeTeam(salida: MiEquipoSalida): string {
  return [
    `Mi equipo, semana del ${salida.desde} al ${salida.hasta} (días de Madrid). Solo lectura.`,
    `Total imputado: ${h(salida.total_horas_imputadas)}; sin presupuesto: ${h(salida.horas_sin_presupuesto)}.`,
    ...salida.por_alias.map((a) => `- ${a.alias}: ${h(a.horas_imputadas)}`),
    ...salida.por_cliente.map((c) => `- ${clienteDe(c.cliente_id)}: ${h(c.horas_imputadas)}`),
    ...(salida.avisos_mas_de_10h.length === 0
      ? []
      : [
          `Cronómetros abiertos más de 10 h (revisar): ${String(salida.avisos_mas_de_10h.length)}.`,
          ...salida.avisos_mas_de_10h.map(
            (a) => `- ${a.alias}: tarea ${a.tarea_id}, ${h(a.horas_abierta)} abierta`,
          ),
        ]),
  ].join("\n");
}

// Lunes (día de Madrid) de la semana a la que pertenece `now`.
export function mondayOfWeek(now: Date): string {
  const day = madridDay(now);
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const back = (weekday + 6) % 7;
  return new Date(Date.parse(`${day}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
}
