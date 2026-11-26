// Repositorio de asociaciones en PostgreSQL (Parte 10, migración 006: app.team_assignments). Las reglas las
// impone la base de datos (CHECK y trigger); aquí se traducen a TeamRuleError con mensajes genéricos.
// Consultas siempre parametrizadas (AM-04). Las fechas se leen como texto AAAA-MM-DD (::text) para que no
// dependan de la zona horaria.
import type pg from "pg";
import {
  TeamRuleError,
  type NewTeamAssignment,
  type TeamAssignment,
  type TeamRepository,
  type TeamRuleCode,
} from "../domain/team.ts";

interface AssignmentRow {
  id: string;
  tecnico_id: string;
  responsable_id: string;
  valid_from: string;
  valid_to: string | null;
  created_by: string;
}

// Consultas fijas, sin interpolación (AM-04): los valores siempre viajan como $1, $2…
const LIST_BY_MANAGER = `SELECT id, tecnico_id, responsable_id, valid_from::text AS valid_from,
  valid_to::text AS valid_to, created_by
  FROM app.team_assignments WHERE responsable_id = $1 ORDER BY valid_from, id`;

const INSERT_ASSIGNMENT = `INSERT INTO app.team_assignments (id, tecnico_id, responsable_id, valid_from, created_by)
  VALUES ($1, $2, $3, $4::date, $5)
  RETURNING id, tecnico_id, responsable_id, valid_from::text AS valid_from,
  valid_to::text AS valid_to, created_by`;

const toAssignment = (row: AssignmentRow): TeamAssignment => ({
  id: row.id,
  technicianId: row.tecnico_id,
  managerId: row.responsable_id,
  validFrom: row.valid_from,
  validTo: row.valid_to,
  createdBy: row.created_by,
});

// Mensajes que lanza el trigger de la migración 006 (RAISE EXCEPTION, SQLSTATE P0001) y los CHECK (23514).
const TRIGGER_RULES: readonly (readonly [string, TeamRuleCode])[] = [
  ["ya tiene un responsable", "technician-has-manager"],
  ["no puede estar a cargo de otro responsable", "manager-is-technician"],
  ["solo puede cerrarse", "already-closed"],
];

function translate(error: unknown): unknown {
  if (typeof error !== "object" || error === null) return error;
  const { code, message } = error as { code?: unknown; message?: unknown };
  // CHECK valid_to > valid_from (el CHECK de «no consigo mismo» se comprueba antes, en assign).
  if (code === "23514") return new TeamRuleError("invalid-period");
  if (code === "P0001" && typeof message === "string") {
    const rule = TRIGGER_RULES.find(([text]) => message.includes(text));
    if (rule !== undefined) return new TeamRuleError(rule[1]);
  }
  return error;
}

export class PostgresTeamRepository implements TeamRepository {
  readonly #pool: Pick<pg.Pool, "query">;

  constructor(pool: Pick<pg.Pool, "query">) {
    this.#pool = pool;
  }

  async listByManager(managerId: string): Promise<readonly TeamAssignment[]> {
    const { rows } = await this.#pool.query<AssignmentRow>(LIST_BY_MANAGER, [managerId]);
    return rows.map(toAssignment);
  }

  async assign(assignment: NewTeamAssignment): Promise<TeamAssignment> {
    if (assignment.technicianId === assignment.managerId)
      throw new TeamRuleError("self-assignment");
    try {
      const { rows } = await this.#pool.query<AssignmentRow>(INSERT_ASSIGNMENT, [
        assignment.id,
        assignment.technicianId,
        assignment.managerId,
        assignment.validFrom,
        assignment.createdBy,
      ]);
      const row = rows[0];
      if (row === undefined) throw new Error("El alta de la asociación no devolvió fila.");
      return toAssignment(row);
    } catch (error) {
      throw translate(error);
    }
  }

  // El trigger rechaza cerrar dos veces; la fila inexistente se detecta por rowCount.
  async close(id: string, validTo: string): Promise<void> {
    try {
      const result = await this.#pool.query(
        "UPDATE app.team_assignments SET valid_to = $2::date WHERE id = $1",
        [id, validTo],
      );
      if (result.rowCount !== 1) throw new TeamRuleError("not-found");
    } catch (error) {
      throw translate(error);
    }
  }
}
