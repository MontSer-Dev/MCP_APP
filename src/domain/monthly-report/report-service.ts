// Servicio del informe mensual (Parte 13; S2, S3, S6). No importa nada de mcp-use, de PostgreSQL, de Zod ni de
// src/security/. El alcance (propio, equipo, todos, resumen) lo decide la función de autorización a través del servicio
// de horas (la misma política y el mismo reparto que `consultar_horas`). Además, antes de nada se pregunta a la función
// de autorización con la acción «informe»: los técnicos no pueden pedir el informe (decisión de la persona responsable,
// cierre de la Parte 13, que sustituye a «pedir su informe» del plan V5). Aquí no se comprueba ningún rol por su cuenta. Los totales salen de las
// mismas filas por sesión, así que coinciden con los de `consultar_horas` para el mismo alcance.
//
// Limitaciones conocidas:
// - Una sesión se cuenta ENTERA en el mes en que empezó; `consultar_horas` parte el tiempo por días, así que
//   para una sesión que cruza el fin de mes los totales pueden diferir por el tiempo del mes siguiente.
// - Los nombres de catálogo (cliente, bloque, proyecto, presupuesto) y los nombres visibles se leen al generar:
//   si después se renombran, un informe de un mes cerrado cambia el TEXTO (no las horas).
// - El historial de equipos no se reescribe, así que lo que ve un responsable de un mes cerrado no cambia.
import type { CatalogRepository } from "../catalog/catalog-repository.ts";
import type { Authorize } from "../authorization.ts";
import { DomainError } from "../errors.ts";
import type { HoursActor, SessionHoursEntry } from "../hours/hours-types.ts";
import type { HoursService } from "../hours/hours-service.ts";
import { formatMadrid, madridDay, madridMonth } from "../time/madrid-time.ts";
import { roundHoursLargestRemainder } from "../time/rounding.ts";
import {
  MAX_RECORD_ROWS,
  NO_BLOCK_LABEL,
  NO_BUDGET_LABEL,
  NO_CLIENT_LABEL,
  NO_PROJECT_LABEL,
  NO_SUBCLIENT_LABEL,
  type ReportModel,
  type ReportRecordRow,
  type ReportRequest,
  type ReportScope,
  type ReportSummary,
  type ReportSummaryRow,
  UNKNOWN_LABEL,
} from "./report-model.ts";
import type { DisplayNameDirectory } from "./report-ports.ts";

export interface ReportServiceDeps {
  // La función de autorización (la misma de todo el servidor): decide si el rol puede pedir el informe.
  readonly authorize: Authorize;
  // Solo se usa `sessionRows`: la política y el reparto son los del servicio de horas.
  readonly hoursService: Pick<HoursService, "sessionRows">;
  readonly catalog: Pick<CatalogRepository, "find" | "findBudget">;
  readonly displayNames: DisplayNameDirectory;
}

const invalid = (message: string): DomainError => new DomainError("entrada_invalida", message);

function monthRange(month: string): { to: string; yearFrom: string; year: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (match === null) throw invalid("El mes debe tener la forma AAAA-MM.");
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    to: `${month}-${String(last).padStart(2, "0")}`,
    yearFrom: `${match[1] ?? ""}-01-01`,
    year,
  };
}

interface Group {
  readonly key: string;
  readonly label: string;
  // Las etiquetas «Sin …» y «(desconocido)» van al final.
  readonly last: boolean;
}

export function createReportService(deps: ReportServiceDeps) {
  // Nombres de catálogo con caché por informe: cada id se pregunta una sola vez.
  function catalogNames() {
    const cache = new Map<string, string>();
    async function cached(key: string, load: () => Promise<string | null>): Promise<string> {
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const name = (await load()) ?? UNKNOWN_LABEL;
      cache.set(key, name);
      return name;
    }
    return {
      client: (id: string) =>
        cached(`c:${id}`, async () => (await deps.catalog.find("cliente", id))?.name ?? null),
      subclient: (id: string) =>
        cached(`s:${id}`, async () => (await deps.catalog.find("subcliente", id))?.name ?? null),
      project: (id: string) =>
        cached(`p:${id}`, async () => (await deps.catalog.find("proyecto", id))?.name ?? null),
      block: (id: string) =>
        cached(`b:${id}`, async () => {
          const block = await deps.catalog.find("bloque", id);
          return block === null ? null : `${block.department} / ${block.name}`;
        }),
      budget: (id: string) =>
        cached(`u:${id}`, async () => (await deps.catalog.findBudget(id))?.number ?? null),
    };
  }

  function summarize(
    all: readonly SessionHoursEntry[],
    inMonth: ReadonlySet<string>,
    groupOf: (entry: SessionHoursEntry) => Group,
  ): readonly ReportSummaryRow[] {
    const groups = new Map<string, { group: Group; monthMs: number; yearMs: number }>();
    for (const entry of all) {
      const group = groupOf(entry);
      const acc = groups.get(group.key) ?? { group, monthMs: 0, yearMs: 0 };
      acc.yearMs += entry.imputedMs;
      if (inMonth.has(entry.sessionId)) acc.monthMs += entry.imputedMs;
      groups.set(group.key, acc);
    }
    const sorted = [...groups.values()].sort(
      (a, b) =>
        Number(a.group.last) - Number(b.group.last) ||
        a.group.label.localeCompare(b.group.label, "es") ||
        a.group.key.localeCompare(b.group.key),
    );
    const month = roundHoursLargestRemainder(sorted.map((g) => g.monthMs));
    const year = roundHoursLargestRemainder(sorted.map((g) => g.yearMs));
    return sorted.map((g, i) => ({
      name: g.group.label,
      monthHours: month.rowsHours[i] ?? 0,
      yearHours: year.rowsHours[i] ?? 0,
    }));
  }

  return {
    async buildMonthlyReport(actor: HoursActor, request: ReportRequest): Promise<ReportModel> {
      // «propio» es la relación más baja: solo se deniega a quien no puede pedir ningún informe (el técnico). El alcance
      // real (equipo, global, resumen) lo sigue decidiendo el servicio de horas.
      if (!deps.authorize({ role: actor.role, action: "informe", relation: "propio" }).allowed) {
        throw new DomainError("no_autorizado", "No tienes permiso para esta operación.");
      }
      const { to, yearFrom, year } = monthRange(request.month);
      const result = await deps.hoursService.sessionRows(actor, {
        from: yearFrom,
        to,
        ...(request.scope === undefined ? {} : { relation: request.scope }),
        ...(request.technicianAlias === undefined
          ? {}
          : { technicianAlias: request.technicianAlias }),
        ...(request.clientId === undefined ? {} : { clientId: request.clientId }),
        ...(request.blockId === undefined ? {} : { blockId: request.blockId }),
        ...(request.reason === undefined ? {} : { reason: request.reason }),
      });
      const all = result.entries;
      const monthEntries = all.filter((e) => madridMonth(e.startedAt) === request.month);
      if (monthEntries.length > MAX_RECORD_ROWS) {
        throw invalid(
          `El informe tiene demasiadas filas (más de ${String(MAX_RECORD_ROWS)}). Acótalo por técnico, cliente o bloque.`,
        );
      }
      const inMonth = new Set(monthEntries.map((e) => e.sessionId));
      const names = catalogNames();

      // Etiquetas de cada dimensión del Resumen.
      const labelOf = async (
        id: string | undefined,
        none: string,
        resolve: (id: string) => Promise<string>,
      ): Promise<Group> => {
        if (id === undefined) return { key: "", label: none, last: true };
        const label = await resolve(id);
        return label === UNKNOWN_LABEL
          ? { key: "?", label, last: true }
          : { key: id, label, last: false };
      };
      const groupsByEntry = new Map<
        string,
        { client: Group; block: Group; subclient: Group; project: Group; budget: Group }
      >();
      for (const entry of all) {
        const t = entry.task;
        groupsByEntry.set(entry.sessionId, {
          client: await labelOf(t?.clientId, NO_CLIENT_LABEL, names.client),
          block: await labelOf(t?.blockId, NO_BLOCK_LABEL, names.block),
          subclient: await labelOf(t?.subclientId, NO_SUBCLIENT_LABEL, names.subclient),
          project: await labelOf(t?.projectId, NO_PROJECT_LABEL, names.project),
          budget: await labelOf(t?.budgetId, NO_BUDGET_LABEL, names.budget),
        });
      }
      const dimension = (pick: "client" | "block" | "subclient" | "project" | "budget") =>
        summarize(all, inMonth, (e) => {
          const found = groupsByEntry.get(e.sessionId);
          if (found === undefined) throw new Error("Falta la etiqueta de una sesión.");
          return found[pick];
        });
      const totalMonth = roundHoursLargestRemainder([
        monthEntries.reduce((sum, e) => sum + e.imputedMs, 0),
      ]);
      const totalYear = roundHoursLargestRemainder([all.reduce((sum, e) => sum + e.imputedMs, 0)]);
      const summary: ReportSummary = {
        byClient: dimension("client"),
        byBlock: dimension("block"),
        bySubclient: dimension("subclient"),
        byProject: dimension("project"),
        byBudget: dimension("budget"),
        totalMonthHours: totalMonth.totalHours,
        totalYearHours: totalYear.totalHours,
      };

      const imputed = roundHoursLargestRemainder(monthEntries.map((e) => e.imputedMs));
      const real = roundHoursLargestRemainder(monthEntries.map((e) => e.realMs));
      const withoutBudgetMs = monthEntries
        .filter((e) => e.task?.budgetId === undefined)
        .reduce((sum, e) => sum + e.imputedMs, 0);

      let record: ReportRecordRow[] = [];
      if (result.detail) {
        const displayNames = await deps.displayNames.displayNamesFor([
          ...new Set(monthEntries.map((e) => e.ownerId)),
        ]);
        record = monthEntries.map((e, i) => {
          const links = groupsByEntry.get(e.sessionId);
          const displayName = displayNames.get(e.ownerId) ?? null;
          const day = madridDay(e.startedAt);
          const endLocal = e.endedAt === null ? null : formatMadrid(e.endedAt);
          const endDay = endLocal === null ? null : endLocal.slice(0, 10);
          return {
            date: day,
            alias: e.alias,
            displayName,
            technician: displayName === null ? e.alias : `${displayName} (${e.alias})`,
            client: links?.client.label === NO_CLIENT_LABEL ? "" : (links?.client.label ?? ""),
            subclient:
              links?.subclient.label === NO_SUBCLIENT_LABEL ? "" : (links?.subclient.label ?? ""),
            project: links?.project.label === NO_PROJECT_LABEL ? "" : (links?.project.label ?? ""),
            budget: links?.budget.label ?? NO_BUDGET_LABEL,
            block: links?.block.label === NO_BLOCK_LABEL ? "" : (links?.block.label ?? ""),
            startTime: formatMadrid(e.startedAt).slice(11),
            endTime: endLocal === null ? null : endLocal.slice(11),
            endDay,
            crossesMidnight: endDay !== null && endDay !== day,
            open: e.endedAt === null,
            realHours: real.rowsHours[i] ?? 0,
            imputedHours: imputed.rowsHours[i] ?? 0,
          };
        });
      }

      const scope: ReportScope =
        result.scope === "propio"
          ? "propio"
          : result.scope === "equipo"
            ? "equipo"
            : result.detail
              ? "global"
              : "resumen";
      const clientName =
        request.clientId === undefined ? null : await names.client(request.clientId);
      const blockName = request.blockId === undefined ? null : await names.block(request.blockId);
      return {
        month: request.month,
        year,
        scope,
        detail: result.detail,
        filters: {
          technicianAlias: result.detail ? (request.technicianAlias ?? null) : null,
          client: clientName,
          block: blockName,
        },
        record,
        summary,
        totals: {
          totalImputedHours: imputed.totalHours,
          totalRealHours: real.totalHours,
          sessionCount: monthEntries.length,
          withoutBudgetHours: roundHoursLargestRemainder([withoutBudgetMs]).totalHours,
        },
      };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
