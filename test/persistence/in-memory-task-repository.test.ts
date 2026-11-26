// Batería de contrato contra el repositorio en memoria.
import { describe, expect, it } from "vitest";
import type pg from "pg";
import { type VisibleSet } from "../../src/domain/team.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";
import { describeTaskRepositoryContract } from "./task-repository-contract.ts";

describeTaskRepositoryContract("en memoria", () => Promise.resolve(new InMemoryTaskRepository()));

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
