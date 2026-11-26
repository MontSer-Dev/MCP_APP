// Alias de técnico en PostgreSQL (Parte 12, D5): se leen de `app.users`, donde el alias es fijo e irrepetible
// (ALIAS-001). Un técnico sin fila o sin alias no aparece en el mapa. Solo se lee el alias: nunca el nombre
// visible, el rol ni el identificador de identidad. SQL parametrizado.
import type pg from "pg";
import type { AliasDirectory } from "../domain/hours/hours-ports.ts";

export class PostgresAliasDirectory implements AliasDirectory {
  constructor(private readonly pool: Pick<pg.Pool, "query">) {}

  async aliasesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (technicianIds.length === 0) return new Map();
    const { rows } = await this.pool.query<{ tecnico_id: string; alias: string }>(
      "SELECT tecnico_id, alias FROM app.users WHERE tecnico_id = ANY($1::uuid[]) AND alias IS NOT NULL",
      [technicianIds],
    );
    return new Map(rows.map((row) => [row.tecnico_id, row.alias]));
  }
}
