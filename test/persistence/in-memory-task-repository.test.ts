// Batería de contrato contra el repositorio en memoria.
import { describe, expect, it } from "vitest";
import type pg from "pg";
import type { AuditChangeLog } from "../../src/domain/audit-changes.ts";
import { type VisibleSet } from "../../src/domain/team.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import {
  describeAuditedTaskContract,
  describeTaskRepositoryContract,
  describeTaskSummaryContract,
} from "./task-repository-contract.ts";

describeTaskRepositoryContract("en memoria", () => Promise.resolve(new InMemoryTaskRepository()));
describeTaskSummaryContract(
  "en memoria",
  () => Promise.resolve(new InMemoryTaskRepository()),
  () =>
    Promise.resolve([
      "9a1b2c3d-1111-4222-8333-aaaaaaaaaa01",
      "9a1b2c3d-1111-4222-8333-aaaaaaaaaa02",
    ] as const),
);

// S5: el filtrado por conjunto visible viaja en la consulta (POL-005). Con un pool falso se comprueba que
// el repositorio de PostgreSQL envía una sola consulta, parametrizada y con las ventanas como parámetros,
// sin cargar todo para filtrar después ni concatenar valores en el SQL.
describe("PostgresTaskRepository: el conjunto visible viaja en la consulta", () => {
  const OWNER = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const queries: { text: string; values: readonly unknown[] }[] = [];
  const pool = {
    query: (text: string, values: readonly unknown[]) => {
      queries.push({ text, values });
      return Promise.resolve({ rows: [], rowCount: 0 });
    },
    connect: () => Promise.reject(new Error("no se usa")),
  } as unknown as Pick<pg.Pool, "query" | "connect">;
  const visible: VisibleSet = {
    kind: "windows",
    windows: [{ ownerId: OWNER, from: new Date("2026-01-01T00:00:00.000Z"), to: null }],
  };

  it("findActiveVisible: una consulta con las ventanas y los filtros como parámetros", async () => {
    queries.length = 0;
    await new PostgresTaskRepository(pool).findActiveVisible(visible, { status: "pendiente" }, 50);

    expect(queries).toHaveLength(1);
    const { text, values } = queries[0] ?? { text: "", values: [] };
    expect(text).toMatch(/unnest\(\$\d+::uuid\[\]/);
    expect(text).toMatch(/deleted_at IS NULL/);
    expect(text).not.toContain(OWNER);
    expect(text).not.toContain("2026-01-01");
    expect(values).toContainEqual([OWNER]);
    expect(values).toContain("pendiente");
    expect(values).toContain(50);
  });

  it("findActiveVisibleById: una consulta por id con las ventanas como parámetros", async () => {
    queries.length = 0;
    await new PostgresTaskRepository(pool).findActiveVisibleById("id-x", visible);

    expect(queries).toHaveLength(1);
    const { text, values } = queries[0] ?? { text: "", values: [] };
    expect(text).toMatch(/unnest\(\$\d+::uuid\[\]/);
    expect(text).not.toContain(OWNER);
    expect(values).toContainEqual([OWNER]);
  });
});

// S9: el cambio y su auditoría son una sola operación. El registro falso imita el CHECK de PostgreSQL
// (resource de como mucho 64 caracteres) para poder forzar el fallo del segundo paso.
describeAuditedTaskContract("en memoria", () => {
  const memoria = new InMemoryAuditChanges();
  const log: AuditChangeLog = {
    record: (event) =>
      (event.resource?.length ?? 0) > 64
        ? Promise.reject(new Error("auditoría rechazada"))
        : memoria.record(event),
  };
  return Promise.resolve({
    repository: new InMemoryTaskRepository(log),
    auditOf: (actor) => Promise.resolve(memoria.events().filter((e) => e.actor === actor)),
    eventoQueFalla: (base) => ({ ...base, resource: "x".repeat(65) }),
  });
});

// Parte 12 (S5): el repositorio en memoria guarda la tarea entera, vínculos incluidos, y los devuelve igual.
describe("repositorio en memoria: tareas con vínculos del catálogo", () => {
  const OWNER = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const AHORA = new Date("2026-11-21T10:00:00.000Z");
  const base = {
    id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c",
    ownerId: OWNER,
    title: "Con vínculos",
    description: null,
    priority: "media" as const,
    status: "pendiente" as const,
    dueDate: null,
    createdAt: AHORA,
    updatedAt: AHORA,
    deletedAt: null,
  };
  const CLIENTE = "a1000000-0000-4000-8000-000000000001";

  it("guarda, devuelve y actualiza los vínculos", async () => {
    const repo = new InMemoryTaskRepository();
    const conVinculos = { ...base, clientId: CLIENTE };
    await repo.insert(conVinculos);

    expect(await repo.findActiveById(base.id, OWNER)).toEqual(conVinculos);
    expect(await repo.update(base)).toBe(true);
    expect(await repo.findActiveById(base.id, OWNER)).toEqual(base);
  });
});
