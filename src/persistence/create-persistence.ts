// Dónde guarda los datos el servidor (Parte 8, A3; decisión L3). Con «memory», los adaptadores en memoria
// (pruebas y demostraciones). Con «postgres», un pool por rol: tareas y auditoría con el rol de la
// aplicación, que solo lee, inserta y actualiza (A4); identidades con el rol de identidad, que la aplicación
// no puede leer (D6, ALIAS-004). Los datos de ejemplo solo existen con la memoria: con PostgreSQL el
// servidor no arranca, para no sembrar tareas ficticias en una base real ni ignorar la opción en silencio.
import pg from "pg";
import type { IdentityResolver } from "../auth/identity-resolver.ts";
import type { DatabaseConnection, PersistenceConfig } from "../config/database-config.ts";
import type { AuditLog } from "../domain/audit-log.ts";
import type { TaskRepository } from "../domain/task-repository.ts";
import { writeInternalLog } from "../observability/internal-log.ts";
import { InMemoryAuditLog } from "./in-memory-audit-log.ts";
import { InMemoryIdentityResolver } from "./in-memory-identity-resolver.ts";
import { InMemoryTaskRepository } from "./in-memory-task-repository.ts";
import { PostgresAuditLog } from "./postgres-audit-log.ts";
import { PostgresIdentityResolver } from "./postgres-identity-resolver.ts";
import { PostgresTaskRepository } from "./postgres-task-repository.ts";

export interface Persistence {
  readonly repository: TaskRepository;
  readonly audit: AuditLog;
  /** El traductor de identidad; `onProvisioned` (datos de ejemplo) solo se admite con la memoria. */
  readonly identities: (onProvisioned?: (tecnicoId: string) => Promise<void>) => IdentityResolver;
}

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
    return {
      repository: new InMemoryTaskRepository(),
      audit: new InMemoryAuditLog(),
      identities: (onProvisioned) =>
        new InMemoryIdentityResolver(onProvisioned === undefined ? {} : { onProvisioned }),
    };
  }
  const app = poolFor(config.app, "app");
  const identity = poolFor(config.identity, "identity");
  return {
    repository: new PostgresTaskRepository(app),
    audit: new PostgresAuditLog(app),
    identities: (onProvisioned) => {
      if (onProvisioned !== undefined) {
        throw new Error("El servidor no está configurado: LOCAL_DEMO_DATA.");
      }
      return new PostgresIdentityResolver(identity);
    },
  };
}
