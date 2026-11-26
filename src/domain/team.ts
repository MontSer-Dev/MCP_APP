// Equipos y conjunto visible (Parte 10, ADR-005; S2, S3 y S5). Un técnico tiene como mucho un responsable
// en cada fecha, con historial desde/hasta. Cambiar asociaciones lo hace solo Administración desde una
// interfaz administrativa fuera del chat (D15): este puerto no se expone como herramienta MCP.
import { type Role, type Scope } from "./authorization.ts";

// Fechas de calendario AAAA-MM-DD. El intervalo es [validFrom, validTo): validTo es exclusivo y null
// significa «vigente».
export interface TeamAssignment {
  readonly id: string;
  readonly technicianId: string;
  readonly managerId: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly createdBy: string;
}

export type NewTeamAssignment = Omit<TeamAssignment, "validTo">;

export type TeamRuleCode =
  | "self-assignment"
  | "technician-has-manager"
  | "manager-is-technician"
  | "invalid-period"
  | "already-closed"
  | "not-found";

// Una regla de equipos no se cumple. El mensaje es genérico: no lleva ids ni nombres.
export class TeamRuleError extends Error {
  readonly code: TeamRuleCode;

  constructor(code: TeamRuleCode) {
    super(`Regla de equipos incumplida: ${code}`);
    this.name = "TeamRuleError";
    this.code = code;
  }
}

export interface TeamRepository {
  // Todas las asociaciones del responsable, vigentes y cerradas, por fecha de inicio.
  listByManager(managerId: string): Promise<readonly TeamAssignment[]>;
  // Alta de una asociación vigente desde `validFrom`. Lanza TeamRuleError si incumple una regla.
  assign(assignment: NewTeamAssignment): Promise<TeamAssignment>;
  // Fija validTo una sola vez (el historial no se borra ni se reescribe). Lanza TeamRuleError.
  close(id: string, validTo: string): Promise<void>;
}

// Ventana de visibilidad sobre las tareas de un propietario, aplicada a su fecha de creación: [from, to).
// null en un extremo significa sin límite.
export interface VisibleWindow {
  readonly ownerId: string;
  readonly from: Date | null;
  readonly to: Date | null;
}

// Lo que ve quien consulta: unas ventanas por propietario o, solo Administración, todo.
export type VisibleSet =
  | { readonly kind: "all" }
  | { readonly kind: "windows"; readonly windows: readonly VisibleWindow[] };

export interface VisibleWindowsInput {
  readonly role: Role;
  // Ámbito que decidió la función de autorización.
  readonly scope: Scope;
  // Identidad autenticada del solicitante.
  readonly ownerId: string;
  // Asociaciones del responsable (solo se usan con el ámbito «equipo»).
  readonly assignments: readonly TeamAssignment[];
}

const NOTHING: VisibleSet = { kind: "windows", windows: [] };

const startOfDayUtc = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const ownWindow = (ownerId: string): VisibleWindow => ({ ownerId, from: null, to: null });

function teamWindows(ownerId: string, assignments: readonly TeamAssignment[]): VisibleSet {
  const team = assignments
    .filter((a) => a.managerId === ownerId)
    .map((a) => ({
      ownerId: a.technicianId,
      from: startOfDayUtc(a.validFrom),
      to: a.validTo === null ? null : startOfDayUtc(a.validTo),
    }));
  return { kind: "windows", windows: [ownWindow(ownerId), ...team] };
}

// Si el rol no encaja con el ámbito, o el ámbito no da acceso a tareas por propietario, no se ve nada.
export function visibleWindows(input: VisibleWindowsInput): VisibleSet {
  const { role, scope, ownerId, assignments } = input;
  if (scope === "propio") return { kind: "windows", windows: [ownWindow(ownerId)] };
  if (scope === "equipo" && role === "responsable") return teamWindows(ownerId, assignments);
  if (scope === "todos" && role === "administracion") return { kind: "all" };
  return NOTHING;
}
