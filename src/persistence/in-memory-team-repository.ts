// Repositorio de asociaciones en memoria (Parte 10). Impone las mismas reglas que la migración 006
// (trigger app.team_assignments_check y CHECK): nadie se asocia consigo mismo, un técnico tiene como mucho
// un responsable por fecha, un responsable no está a cargo de otro responsable en fechas solapadas,
// validTo > validFrom, solo se cierra una vez y no se borra.
import {
  TeamRuleError,
  type NewTeamAssignment,
  type TeamAssignment,
  type TeamRepository,
} from "../domain/team.ts";

// Intervalos [from, to) con fechas AAAA-MM-DD: el orden de texto es el orden de fechas.
function overlap(a: TeamAssignment, b: TeamAssignment): boolean {
  const aEndsAfterBStarts = a.validTo === null || b.validFrom < a.validTo;
  const bEndsAfterAStarts = b.validTo === null || a.validFrom < b.validTo;
  return aEndsAfterBStarts && bEndsAfterAStarts;
}

export class InMemoryTeamRepository implements TeamRepository {
  readonly #items = new Map<string, TeamAssignment>();

  listByManager(managerId: string): Promise<readonly TeamAssignment[]> {
    const mine = [...this.#items.values()]
      .filter((a) => a.managerId === managerId)
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id));
    return Promise.resolve(mine);
  }

  assign(input: NewTeamAssignment): Promise<TeamAssignment> {
    const next: TeamAssignment = { ...input, validTo: null };
    const broken = this.#brokenRule(next);
    if (broken !== null) return Promise.reject(new TeamRuleError(broken));
    this.#items.set(next.id, next);
    return Promise.resolve(next);
  }

  close(id: string, validTo: string): Promise<void> {
    const stored = this.#items.get(id);
    if (stored === undefined) return Promise.reject(new TeamRuleError("not-found"));
    if (stored.validTo !== null) return Promise.reject(new TeamRuleError("already-closed"));
    if (validTo <= stored.validFrom) return Promise.reject(new TeamRuleError("invalid-period"));
    this.#items.set(id, { ...stored, validTo });
    return Promise.resolve();
  }

  #brokenRule(
    next: TeamAssignment,
  ): "self-assignment" | "technician-has-manager" | "manager-is-technician" | null {
    if (next.technicianId === next.managerId) return "self-assignment";
    const others = [...this.#items.values()].filter((a) => a.id !== next.id && overlap(a, next));
    if (others.some((a) => a.technicianId === next.technicianId)) return "technician-has-manager";
    if (others.some((a) => a.technicianId === next.managerId || a.managerId === next.technicianId))
      return "manager-is-technician";
    return null;
  }
}
