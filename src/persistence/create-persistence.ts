// Dónde guarda los datos el servidor (Parte 8, A3; decisión L3). Con «memory», los adaptadores en memoria
// (pruebas y demostraciones). Con «postgres», un pool por rol: tareas, auditoría, periodos y auditoría de
// cambios con el rol de la aplicación, que solo lee, inserta y actualiza (A4); identidades con el rol de
// identidad, que la aplicación no puede leer (D6, ALIAS-004). Los datos de ejemplo solo existen con la
// memoria: con PostgreSQL el servidor no arranca, para no sembrar tareas ficticias en una base real ni
// ignorar la opción en silencio.
import pg from "pg";
import type { IdentityResolver } from "../auth/identity-resolver.ts";
import type { DatabaseConnection, PersistenceConfig } from "../config/database-config.ts";
import type { AuditChangeLog } from "../domain/audit-changes.ts";
import type { AuditLog } from "../domain/audit-log.ts";
import type { CatalogRepository, HoursUsage } from "../domain/catalog/catalog-repository.ts";
import type { PeriodRepository } from "../domain/period.ts";
import type { TaskRepository } from "../domain/task-repository.ts";
import { writeInternalLog } from "../observability/internal-log.ts";
import { InMemoryAuditChanges } from "./in-memory-audit-changes.ts";
import { InMemoryAuditLog } from "./in-memory-audit-log.ts";
import { InMemoryCatalogRepository } from "./in-memory-catalog-repository.ts";
import { InMemoryIdentityResolver } from "./in-memory-identity-resolver.ts";
import { InMemoryPeriodRepository } from "./in-memory-period-repository.ts";
import { InMemoryTaskRepository } from "./in-memory-task-repository.ts";
import { PostgresAuditChanges } from "./postgres-audit-changes.ts";
import { PostgresAuditLog } from "./postgres-audit-log.ts";
import { PostgresCatalogRepository } from "./postgres-catalog-repository.ts";
import { PostgresIdentityResolver } from "./postgres-identity-resolver.ts";
import { PostgresPeriodRepository } from "./postgres-period-repository.ts";
import { PostgresTaskRepository } from "./postgres-task-repository.ts";

export interface Persistence {
  readonly repository: TaskRepository;
  readonly audit: AuditLog;
  /** Estado abierto o cerrado de cada mes (Parte 10, D11). */
  readonly periods: PeriodRepository;
  /** Auditoría de cambios con valor anterior y nuevo (Parte 10, S4). */
  readonly auditChanges: AuditChangeLog;
  /** Catálogos (clientes, subclientes, proyectos y bloques) y presupuestos (Parte 11). */
  readonly catalog: CatalogRepository;
  /** Dice si algo tiene horas registradas (D12). Hoy nada las tiene: las horas llegan en la Parte 12. */
  readonly hoursUsage: HoursUsage;
  /** El traductor de identidad; `onProvisioned` (datos de ejemplo) solo se admite con la memoria. */
  readonly identities: (onProvisioned?: (tecnicoId: string) => Promise<void>) => IdentityResolver;
}

// Parte 11: las horas llegan en la Parte 12, así que de momento nada las tiene y los catálogos se pueden
// desactivar y los presupuestos borrar. La Parte 12 sustituye esto por la consulta real.
const NO_HOURS_YET: HoursUsage = { hasHours: () => Promise.resolve(false) };

// Si la base no responde, una petición falla pronto en lugar de quedarse esperando.
const CONNECTION_TIMEOUT_MS = 10_000;

function poolFor(connection: DatabaseConnection, role: "app" | "identity"): pg.Pool {
  const pool = new pg.Pool({ ...connection, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
  // Un error de una conexión inactiva no debe tumbar el servidor. Se registra sin el mensaje de PostgreSQL
  // (puede nombrar el usuario o la base): solo el rol y el código de error.
  pool.on("error", (error: Error & { code?: unknown }) => {
    writeInternalLog({
      evento: "error_pool_base_de_datos",
      rol: role,
      codigo: typeof error.code === "string" ? error.code : undefined,
    });
  });
  return pool;
}

export function createPersistence(config: PersistenceConfig): Persistence {
  if (config.kind === "memory") {
    // Un solo registro de cambios: las tareas y los periodos auditan en él (S9) y las lecturas lo ven.
    const auditChanges = new InMemoryAuditChanges();
    return {
      repository: new InMemoryTaskRepository(auditChanges),
      audit: new InMemoryAuditLog(),
      periods: new InMemoryPeriodRepository(auditChanges),
      auditChanges,
      catalog: new InMemoryCatalogRepository(auditChanges),
      hoursUsage: NO_HOURS_YET,
      identities: (onProvisioned) =>
        new InMemoryIdentityResolver(onProvisioned === undefined ? {} : { onProvisioned }),
    };
  }
  const app = poolFor(config.app, "app");
  const identity = poolFor(config.identity, "identity");
  return {
    repository: new PostgresTaskRepository(app),
    audit: new PostgresAuditLog(app),
    periods: new PostgresPeriodRepository(app),
    auditChanges: new PostgresAuditChanges(app),
    catalog: new PostgresCatalogRepository(app),
    hoursUsage: NO_HOURS_YET,
    identities: (onProvisioned) => {
      if (onProvisioned !== undefined) {
        throw new Error("El servidor no está configurado: LOCAL_DEMO_DATA.");
      }
      return new PostgresIdentityResolver(identity);
    },
  };
}
