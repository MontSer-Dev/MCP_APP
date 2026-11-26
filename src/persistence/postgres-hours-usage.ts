// HoursUsage y directorio de técnicos en PostgreSQL (Parte 12, S10). Consultas siempre parametrizadas: el id
// va como parámetro y las columnas se escriben literales (una consulta por tipo, sin interpolar texto, AM-04).
// Una sesión anulada (deleted_at) no cuenta; las horas de una tarea borrada sí. Usa el rol de la aplicación.
import type pg from "pg";
import type { HoursOwnerKind, HoursUsage } from "../domain/catalog/catalog-repository.ts";
import type { TechnicianDirectory } from "../domain/hours/hours-ports.ts";

const HAS_HOURS: Record<HoursOwnerKind, string> = {
  cliente:
    "SELECT 1 FROM app.work_sessions s JOIN app.tasks t ON t.id = s.task_id WHERE s.deleted_at IS NULL AND t.client_id = $1 LIMIT 1",
  subcliente:
    "SELECT 1 FROM app.work_sessions s JOIN app.tasks t ON t.id = s.task_id WHERE s.deleted_at IS NULL AND t.subclient_id = $1 LIMIT 1",
  proyecto:
    "SELECT 1 FROM app.work_sessions s JOIN app.tasks t ON t.id = s.task_id WHERE s.deleted_at IS NULL AND t.project_id = $1 LIMIT 1",
  bloque:
    "SELECT 1 FROM app.work_sessions s JOIN app.tasks t ON t.id = s.task_id WHERE s.deleted_at IS NULL AND t.block_id = $1 LIMIT 1",
  presupuesto:
    "SELECT 1 FROM app.work_sessions s JOIN app.tasks t ON t.id = s.task_id WHERE s.deleted_at IS NULL AND t.budget_id = $1 LIMIT 1",
};

export class PostgresHoursUsage implements HoursUsage {
  constructor(private readonly pool: pg.Pool) {}

  async hasHours(kind: HoursOwnerKind, id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(HAS_HOURS[kind], [id]);
    return (rowCount ?? 0) > 0;
  }
}

export class PostgresTechnicianDirectory implements TechnicianDirectory {
  constructor(private readonly pool: pg.Pool) {}

  async listTechnicianIds(): Promise<readonly string[]> {
    const { rows } = await this.pool.query<{ owner_id: string }>(
      "SELECT DISTINCT owner_id FROM app.work_sessions WHERE deleted_at IS NULL ORDER BY owner_id",
    );
    return rows.map((row) => row.owner_id);
  }
}
