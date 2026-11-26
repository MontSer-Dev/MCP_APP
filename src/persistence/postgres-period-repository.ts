// Repositorio de periodos en PostgreSQL (Parte 10, T5; migración 006, app.month_periods). Consultas
// parametrizadas. La clave es el primer día del mes; sin fila, el mes está abierto.
import type pg from "pg";
import type { ChangeEvent } from "../domain/audit-changes.ts";
import type { PeriodChange, PeriodRepository, PeriodState } from "../domain/period.ts";
import { inTransaction, insertAuditChange } from "./postgres-audit-changes.ts";

// `month` es de tipo date: se compara como texto `AAAA-MM-DD` para evitar conversiones por zona horaria.
const SELECT = "SELECT state FROM app.month_periods WHERE month = $1::date";

const UPSERT = `INSERT INTO app.month_periods (month, state, changed_at, changed_by)
  VALUES ($1::date, $2, $3, $4)
  ON CONFLICT (month) DO UPDATE
  SET state = EXCLUDED.state, changed_at = EXCLUDED.changed_at, changed_by = EXCLUDED.changed_by`;

const upsertParams = (change: PeriodChange): [string, PeriodState, Date, string] => [
  change.month,
  change.state,
  change.changedAt,
  change.changedBy,
];

export class PostgresPeriodRepository implements PeriodRepository {
  constructor(private readonly pool: pg.Pool) {}

  async getState(month: string): Promise<PeriodState> {
    const { rows } = await this.pool.query<{ state: PeriodState }>(SELECT, [month]);
    return rows[0]?.state ?? "abierto";
  }

  async setState(change: PeriodChange): Promise<void> {
    await this.pool.query(UPSERT, upsertParams(change));
  }

  // S9 (L18): el cambio de estado y su auditoría en una sola transacción: si falla cualquiera, no se aplica
  // ninguno y el error se propaga.
  async setStateAudited(change: PeriodChange, event: ChangeEvent): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query(UPSERT, upsertParams(change));
      await insertAuditChange(client, event);
      return { commit: true, result: undefined };
    });
  }
}
