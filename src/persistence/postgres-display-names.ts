// Nombres visibles de técnicos en PostgreSQL (Parte 13, D3): se leen de `app.users.nombre_visible`. Un técnico sin
// fila o sin nombre visible no aparece en el mapa. Solo se lee el nombre visible: nunca el rol ni identidad
// alguna. SQL parametrizado, con las columnas escritas literales.
import type pg from "pg";
import type { DisplayNameDirectory } from "../domain/monthly-report/report-ports.ts";

export class PostgresDisplayNames implements DisplayNameDirectory {
  constructor(private readonly pool: Pick<pg.Pool, "query">) {}

  async displayNamesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (technicianIds.length === 0) return new Map();
    const { rows } = await this.pool.query<{ tecnico_id: string; nombre_visible: string }>(
      "SELECT tecnico_id, nombre_visible FROM app.users WHERE tecnico_id = ANY($1::uuid[]) AND nombre_visible IS NOT NULL",
      [technicianIds],
    );
    return new Map(rows.map((row) => [row.tecnico_id, row.nombre_visible]));
  }
}
