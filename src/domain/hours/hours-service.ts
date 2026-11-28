// Servicio de horas (Parte 12; S4 consultar_horas, S7 datos de «Mi trabajo» y «Mi equipo», S8). No importa nada
// de mcp-use, de PostgreSQL, de Zod ni de src/security/. TODO permiso lo decide la función de autorización
// inyectada (`authorize`): aquí no se comprueba ningún rol. El servicio solo usa el ámbito que ella devuelve.
//
// Reparto: las sesiones de UN técnico se reparten entre sí (allocateTime), nunca entre técnicos. Cada sesión se
// parte primero por días de Madrid para poder dar el «total imputado en el día»; como el reparto es puntual en
// el tiempo, repartir los trozos da el mismo resultado que repartir las sesiones enteras.
//
// Supuestos: las ventanas de visibilidad del responsable (fechas en que el técnico estuvo a su cargo) se aplican
// al INICIO de la sesión, igual que en la Parte 10 se aplican a la creación de la tarea. Una sesión abierta
// cuenta hasta `now`. La salida es solo la autorizada (D1): alias, horas y vínculos del catálogo.
import type { Authorize, Scope } from "../authorization.ts";
import type { DetailAccess } from "../detail-access.ts";
import { DomainError } from "../errors.ts";
import type { SessionRepository } from "../sessions/session-repository.ts";
import type { Task } from "../task.ts";
import type { TaskRepository } from "../task-repository.ts";
import { visibleWindows, type TeamRepository, type VisibleSet } from "../team.ts";
import { allocateTime } from "../time/allocation.ts";
import { formatMadrid, madridDay, splitByMadridDay } from "../time/madrid-time.ts";
import { roundHoursLargestRemainder } from "../time/rounding.ts";
import { needsReview } from "../time/session-review.ts";
import type { AliasDirectory, TechnicianDirectory } from "./hours-ports.ts";
import type {
  DaySessionRow,
  HoursActor,
  HoursFilters,
  HoursResult,
  HoursRow,
  MyDay,
  SessionHoursEntry,
  SessionRowsRequest,
  SessionRowsResult,
  TeamWeek,
} from "./hours-types.ts";

export interface HoursServiceDeps {
  readonly authorize: Authorize;
  readonly sessions: Pick<
    SessionRepository,
    "findByOwnerBetween" | "findOpenByOwner" | "taskIdsWithSessions"
  >;
  readonly tasks: Pick<TaskRepository, "findByIds">;
  readonly team: Pick<TeamRepository, "listByManager">;
  readonly directory: TechnicianDirectory;
  readonly aliases: AliasDirectory;
  readonly detailAccess: Pick<DetailAccess, "requestDetail">;
  // Reloj inyectable (nunca `new Date()` dentro de la lógica).
  readonly now?: () => Date;
}

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 400;
const UNKNOWN_ALIAS = "TEC-????";

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);
const denied = (): DomainError =>
  new DomainError("no_autorizado", "No tienes permiso para esta operación.");

function parseDay(value: string, label: string): number {
  const time = Date.parse(`${value}T00:00:00Z`);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().startsWith(value);
  if (!valid) throw invalid(`${label} no es una fecha válida (AAAA-MM-DD).`);
  return time;
}

function checkRange(from: string, to: string): void {
  const start = parseDay(from, "La fecha inicial");
  const end = parseDay(to, "La fecha final");
  if (end < start) throw invalid("La fecha final no puede ser anterior a la inicial.");
  if ((end - start) / DAY_MS > MAX_RANGE_DAYS) throw invalid("El intervalo es demasiado largo.");
}

const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

// Un trozo de sesión dentro de un día de Madrid, con su reparto.
interface Slice {
  readonly ownerId: string;
  readonly sessionId: string;
  readonly sessionStart: Date;
  readonly sessionEnd: Date | null;
  readonly taskId: string;
  readonly day: string;
  readonly realMs: number;
  readonly imputedMs: number;
}

interface Linked extends Slice {
  readonly task: Task | undefined;
}

const byId = (a: string | null, b: string | null): number =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b);

const hours = (ms: number): number => roundHoursLargestRemainder([ms]).rowsHours[0] ?? 0;

export function createHoursService(deps: HoursServiceDeps) {
  const now = deps.now ?? (() => new Date());

  // Pregunta a la función de autorización con cada relación, de la más amplia a la propia, y se queda con la
  // primera que permite. El ámbito que devuelve es lo único que decide qué se ve.
  function decide(actor: HoursActor, relations: readonly ("equipo" | "propio")[]): Scope {
    for (const relation of relations) {
      const decision = deps.authorize({ role: actor.role, action: "ver", relation });
      if (decision.allowed) return decision.scope;
    }
    throw denied();
  }

  // Trozos por día de Madrid de las sesiones de cada técnico, con su reparto, para los días [from, to].
  // Con `bySessionStart` (informe mensual) se devuelven TODOS los trozos de las sesiones cuyo día de inicio está
  // en [from, to], aunque algunos caigan fuera; el intervalo de búsqueda se ensancha por la duración máxima de
  // una sesión (7 días) para que el reparto vea a todas las que coinciden con ellas.
  async function slicesOf(
    ownerIds: readonly string[],
    from: string,
    to: string,
    bySessionStart = false,
  ): Promise<Slice[]> {
    const margin = bySessionStart ? 9 : 1;
    const lo = new Date(parseDay(from, "La fecha inicial") - margin * DAY_MS);
    const hi = new Date(parseDay(to, "La fecha final") + (bySessionStart ? 9 : 2) * DAY_MS);
    const current = now();
    const out: Slice[] = [];
    for (const ownerId of ownerIds) {
      const sessions = await deps.sessions.findByOwnerBetween(ownerId, lo, hi);
      const parts = sessions.flatMap((s) => {
        const end = s.endedAt ?? current;
        if (end.getTime() <= s.startedAt.getTime()) return [];
        return splitByMadridDay(s.startedAt, end).map((p) => ({
          ...p,
          sessionId: s.id,
          sessionStart: s.startedAt,
          sessionEnd: s.endedAt,
          taskId: s.taskId,
        }));
      });
      const allocation = allocateTime(
        parts.map((p) => ({ taskId: p.taskId, start: p.start, end: p.end })),
      );
      parts.forEach((p, index) => {
        const counted = bySessionStart ? madridDay(p.sessionStart) : p.day;
        if (counted < from || counted > to) return;
        out.push({
          ownerId,
          sessionId: p.sessionId,
          sessionStart: p.sessionStart,
          sessionEnd: p.sessionEnd,
          taskId: p.taskId,
          day: p.day,
          realMs: p.milliseconds,
          imputedMs: allocation.perSession[index] ?? 0,
        });
      });
    }
    return out;
  }

  async function withTasks(slices: readonly Slice[]): Promise<Linked[]> {
    const found = await deps.tasks.findByIds([...new Set(slices.map((s) => s.taskId))]);
    const byTask = new Map(found.map((task) => [task.id, task]));
    return slices.map((s) => ({ ...s, task: byTask.get(s.taskId) }));
  }

  function isVisible(visible: VisibleSet, s: { ownerId: string; sessionStart: Date }): boolean {
    if (visible.kind === "all") return true;
    const start = s.sessionStart.getTime();
    return visible.windows.some(
      (w) =>
        w.ownerId === s.ownerId &&
        (w.from === null || start >= w.from.getTime()) &&
        (w.to === null || start < w.to.getTime()),
    );
  }

  // Técnicos y visibilidad que corresponden a un ámbito decidido por la función de autorización.
  async function scopeAccess(
    actor: HoursActor,
    scope: Scope,
  ): Promise<{ owners: readonly string[]; visible: VisibleSet }> {
    if (actor.role === null) throw denied();
    if (scope === "propio") {
      return { owners: [actor.id], visible: { kind: "all" } };
    }
    if (scope === "equipo") {
      const assignments = await deps.team.listByManager(actor.id);
      const visible = visibleWindows({ role: actor.role, scope, ownerId: actor.id, assignments });
      const owners = visible.kind === "all" ? [] : visible.windows.map((w) => w.ownerId);
      return { owners: [...new Set(owners)], visible };
    }
    if (scope === "todos" || scope === "resumen" || scope === "detalle_con_motivo") {
      return { owners: await deps.directory.listTechnicianIds(), visible: { kind: "all" } };
    }
    throw denied();
  }

  const matches = (
    task: Task | undefined,
    filters: HoursFilters & { readonly blockId?: string },
  ): boolean =>
    (filters.blockId === undefined || task?.blockId === filters.blockId) &&
    (filters.clientId === undefined || task?.clientId === filters.clientId) &&
    (filters.projectId === undefined || task?.projectId === filters.projectId) &&
    (filters.budgetId === undefined || task?.budgetId === filters.budgetId);

  async function aliasMap(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return deps.aliases.aliasesFor([...new Set(ids)]);
  }

  function summarize(slices: readonly Linked[]) {
    const perClient = new Map<string | null, number>();
    let withoutBudget = 0;
    for (const s of slices) {
      const client = s.task?.clientId ?? null;
      perClient.set(client, (perClient.get(client) ?? 0) + s.imputedMs);
      if (s.task?.budgetId === undefined) withoutBudget += s.imputedMs;
    }
    const clients = [...perClient.entries()].sort((a, b) => byId(a[0], b[0]));
    const total = roundHoursLargestRemainder(clients.map(([, ms]) => ms));
    return {
      byClient: clients.map(([clientId], i) => ({
        clientId,
        imputedHours: total.rowsHours[i] ?? 0,
      })),
      withoutBudgetHours: hours(withoutBudget),
      totalImputedHours: total.totalHours,
    };
  }

  return {
    // De esas tareas (siempre del propio solicitante), cuáles se han empezado alguna vez. Mismo ámbito que «mi día».
    async startedTasks(
      actor: HoursActor,
      taskIds: readonly string[],
    ): Promise<ReadonlySet<string>> {
      decide(actor, ["propio"]);
      return deps.sessions.taskIdsWithSessions(actor.id, taskIds);
    },

    // «Mi trabajo»: las sesiones del propio técnico en un día de Madrid.
    async myDay(actor: HoursActor, day: string): Promise<MyDay> {
      parseDay(day, "El día");
      // Pase lo que pase con el ámbito, «mi día» son siempre las sesiones del propio solicitante.
      decide(actor, ["propio"]);
      const own = (await slicesOf([actor.id], day, day)).filter((s) => s.day === day);
      const perSession = new Map<string, { slice: Slice; imputed: number }>();
      for (const s of own) {
        const entry = perSession.get(s.sessionId);
        perSession.set(s.sessionId, {
          slice: entry?.slice ?? s,
          imputed: (entry?.imputed ?? 0) + s.imputedMs,
        });
      }
      const entries = [...perSession.values()].sort(
        (a, b) =>
          a.slice.sessionStart.getTime() - b.slice.sessionStart.getTime() ||
          a.slice.sessionId.localeCompare(b.slice.sessionId),
      );
      const rounded = roundHoursLargestRemainder(entries.map((e) => e.imputed));
      const sessionsInRange = await deps.sessions.findByOwnerBetween(
        actor.id,
        new Date(parseDay(day, "El día") - DAY_MS),
        new Date(parseDay(day, "El día") + 2 * DAY_MS),
      );
      const ends = new Map(sessionsInRange.map((s) => [s.id, s.endedAt]));
      const rows: DaySessionRow[] = entries.map((e, i) => ({
        sessionId: e.slice.sessionId,
        taskId: e.slice.taskId,
        startedAt: e.slice.sessionStart.toISOString(),
        endedAt: ends.get(e.slice.sessionId)?.toISOString() ?? null,
        startedLocal: formatMadrid(e.slice.sessionStart),
        imputedHours: rounded.rowsHours[i] ?? 0,
      }));
      const open = await deps.sessions.findOpenByOwner(actor.id);
      return {
        day,
        sessions: rows,
        running: open.map((s) => ({
          sessionId: s.id,
          taskId: s.taskId,
          startedAt: s.startedAt.toISOString(),
        })),
        totalImputedHours: rounded.totalHours,
      };
    },

    // consultar_horas: horas dentro del ámbito que decide la función de autorización (S4, D1, D2).
    async query(actor: HoursActor, filters: HoursFilters, reason?: string): Promise<HoursResult> {
      checkRange(filters.from, filters.to);
      const scope = decide(actor, ["equipo", "propio"]);
      let detail = scope !== "resumen";
      if (scope === "resumen" && reason !== undefined && reason.trim() !== "") {
        // La decisión y la auditoría son de `detail-access`: sin motivo válido o sin rastro, la consulta falla.
        if (actor.role === null) throw denied();
        await deps.detailAccess.requestDetail({ id: actor.id, role: actor.role }, reason);
        detail = true;
      }
      const access = await scopeAccess(actor, scope);
      const slices = (await slicesOf(access.owners, filters.from, filters.to)).filter((s) =>
        isVisible(access.visible, s),
      );
      const linked = (await withTasks(slices)).filter((s) => matches(s.task, filters));

      if (!detail) return { kind: "summary", ...summarize(linked) };

      const aliases = await aliasMap(linked.map((s) => s.ownerId));
      const perRow = new Map<
        string,
        { owner: string; task: string; imputed: number; real: number; link: Linked }
      >();
      for (const s of linked) {
        const key = `${s.ownerId}|${s.taskId}`;
        const entry = perRow.get(key);
        perRow.set(key, {
          owner: s.ownerId,
          task: s.taskId,
          imputed: (entry?.imputed ?? 0) + s.imputedMs,
          real: (entry?.real ?? 0) + s.realMs,
          link: entry?.link ?? s,
        });
      }
      const aliasOf = (id: string): string => aliases.get(id) ?? UNKNOWN_ALIAS;
      const entries = [...perRow.values()].sort(
        (a, b) => aliasOf(a.owner).localeCompare(aliasOf(b.owner)) || a.task.localeCompare(b.task),
      );
      const imputed = roundHoursLargestRemainder(entries.map((e) => e.imputed));
      const real = roundHoursLargestRemainder(entries.map((e) => e.real));
      const rows: HoursRow[] = entries.map((e, i) => ({
        alias: aliasOf(e.owner),
        taskId: e.task,
        clientId: e.link.task?.clientId ?? null,
        subclientId: e.link.task?.subclientId ?? null,
        projectId: e.link.task?.projectId ?? null,
        blockId: e.link.task?.blockId ?? null,
        budgetId: e.link.task?.budgetId ?? null,
        imputedHours: imputed.rowsHours[i] ?? 0,
        realHours: real.rowsHours[i] ?? 0,
      }));
      return {
        kind: "detail",
        rows,
        totalImputedHours: imputed.totalHours,
        totalRealHours: real.totalHours,
      };
    },

    // Parte 13: una fila por SESIÓN que empezó en [from, to] (días de Madrid) dentro del ámbito que decide la
    // función de autorización. Misma política que `query`: sin motivo, Dirección solo recibe resúmenes
    // (`detail: false`); con motivo válido recibe el detalle y queda auditado; un alias que no está en el ámbito
    // se deniega igual que cualquier otro acceso fuera de él, sin revelar si existe.
    async sessionRows(actor: HoursActor, request: SessionRowsRequest): Promise<SessionRowsResult> {
      checkRange(request.from, request.to);
      const explicit = request.relation;
      const scope = decide(actor, explicit === undefined ? ["propio"] : [explicit]);
      let detail = scope !== "resumen";
      if (scope === "resumen" && request.reason !== undefined && request.reason.trim() !== "") {
        if (actor.role === null) throw denied();
        await deps.detailAccess.requestDetail({ id: actor.id, role: actor.role }, request.reason);
        detail = true;
      }
      // Sin detalle (Dirección sin motivo) un filtro por técnico daría el total de UN técnico dentro de un resumen:
      // se deniega igual que un alias fuera de ámbito, sin revelar si existe (verificación independiente, B1).
      if (!detail && request.technicianAlias !== undefined) throw denied();
      const access = await scopeAccess(actor, scope);
      // Pedir «propio» de forma explícita estrecha el ámbito al propio solicitante (nunca lo amplía).
      const narrowed = explicit === "propio" && scope !== "resumen";
      let owners = narrowed ? [actor.id] : [...access.owners];
      const aliases = await aliasMap(owners);
      if (request.technicianAlias !== undefined) {
        owners = owners.filter((id) => aliases.get(id) === request.technicianAlias);
        if (owners.length === 0) throw denied();
      }
      const slices = (await slicesOf(owners, request.from, request.to, true)).filter((s) =>
        isVisible(narrowed ? { kind: "all" } : access.visible, s),
      );
      const linked = (await withTasks(slices)).filter((s) => matches(s.task, request));
      const aliasOf = (id: string): string => aliases.get(id) ?? UNKNOWN_ALIAS;
      const perSession = new Map<string, SessionHoursEntry>();
      for (const s of linked) {
        const entry = perSession.get(s.sessionId);
        perSession.set(s.sessionId, {
          ownerId: s.ownerId,
          alias: aliasOf(s.ownerId),
          sessionId: s.sessionId,
          taskId: s.taskId,
          task: s.task,
          startedAt: s.sessionStart,
          endedAt: s.sessionEnd,
          realMs: (entry?.realMs ?? 0) + s.realMs,
          imputedMs: (entry?.imputedMs ?? 0) + s.imputedMs,
        });
      }
      // Orden estable y explícito: inicio, alias, fin, tarea e identificador de sesión.
      const entries = [...perSession.values()].sort(
        (a, b) =>
          a.startedAt.getTime() - b.startedAt.getTime() ||
          a.alias.localeCompare(b.alias) ||
          (a.endedAt?.getTime() ?? Infinity) - (b.endedAt?.getTime() ?? Infinity) ||
          a.taskId.localeCompare(b.taskId) ||
          a.sessionId.localeCompare(b.sessionId),
      );
      return { detail, scope, entries };
    },

    // «Mi equipo» (solo lectura): la semana que empieza el lunes `monday`.
    async teamWeek(actor: HoursActor, monday: string): Promise<TeamWeek> {
      const start = parseDay(monday, "El día");
      if (new Date(start).getUTCDay() !== 1) throw invalid("La semana debe empezar en lunes.");
      const to = addDays(monday, 6);
      const scope = decide(actor, ["equipo"]);
      if (scope !== "equipo" && scope !== "todos") throw denied();
      const access = await scopeAccess(actor, scope);
      const slices = (await slicesOf(access.owners, monday, to)).filter((s) =>
        isVisible(access.visible, s),
      );
      const linked = await withTasks(slices);
      const aliases = await aliasMap(access.owners);
      const aliasOf = (id: string): string => aliases.get(id) ?? UNKNOWN_ALIAS;

      const perAlias = new Map<string, number>();
      for (const s of linked) {
        perAlias.set(aliasOf(s.ownerId), (perAlias.get(aliasOf(s.ownerId)) ?? 0) + s.imputedMs);
      }
      const aliasRows = [...perAlias.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      const roundedAlias = roundHoursLargestRemainder(aliasRows.map(([, ms]) => ms));
      const summary = summarize(linked);

      const current = now();
      const openOver: { alias: string; taskId: string; openHours: number }[] = [];
      for (const ownerId of access.owners) {
        for (const s of await deps.sessions.findOpenByOwner(ownerId)) {
          const visibleSession = isVisible(access.visible, { ownerId, sessionStart: s.startedAt });
          if (visibleSession && needsReview({ start: s.startedAt, end: s.endedAt }, current)) {
            openOver.push({
              alias: aliasOf(ownerId),
              taskId: s.taskId,
              openHours: hours(current.getTime() - s.startedAt.getTime()),
            });
          }
        }
      }
      openOver.sort((a, b) => a.alias.localeCompare(b.alias) || a.taskId.localeCompare(b.taskId));

      return {
        from: monday,
        to,
        totalImputedHours: roundedAlias.totalHours,
        byAlias: aliasRows.map(([alias], i) => ({
          alias,
          imputedHours: roundedAlias.rowsHours[i] ?? 0,
        })),
        byClient: summary.byClient,
        withoutBudgetHours: summary.withoutBudgetHours,
        openOver10h: openOver,
      };
    },
  };
}

export type HoursService = ReturnType<typeof createHoursService>;
