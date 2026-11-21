// Avisos R1-001, R3-001 y R4-001 de la revisión de la PR C: si falla el INSERT y después también el
// ROLLBACK (conexión perdida), llega el error original y la conexión rota se descarta, no vuelve al pool.
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { type Task } from "../../src/domain/task.ts";
import { PostgresTaskRepository } from "../../src/persistence/postgres-task-repository.ts";

const tarea: Task = {
  id: "8f8b5a2e-6c1d-4e9a-8b7f-000000000001",
  ownerId: "8888aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  title: "Tarea",
  description: null,
  priority: "media",
  status: "pendiente",
  dueDate: null,
  createdAt: new Date("2026-11-21T10:00:00.000Z"),
  updatedAt: new Date("2026-11-21T10:00:00.000Z"),
  deletedAt: null,
};

describe("transacción de insertWithinLimit cuando la conexión falla", () => {
  it("devuelve el error original y descarta la conexión aunque falle el ROLLBACK", async () => {
    const release = vi.fn();
    const cliente = {
      query: (text: string) => {
        if (text.startsWith("INSERT")) return Promise.reject(new Error("fallo del INSERT"));
        if (text === "ROLLBACK") return Promise.reject(new Error("conexión perdida"));
        if (text.includes("count(*)")) return Promise.resolve({ rows: [{ count: 0 }] });
        return Promise.resolve({ rows: [] });
      },
      release,
    };
    const pool = {
      query: () => Promise.reject(new Error("no se usa")),
      connect: () => Promise.resolve(cliente),
    } as unknown as pg.Pool;

    await expect(new PostgresTaskRepository(pool).insertWithinLimit(tarea, 500)).rejects.toThrow(
      "fallo del INSERT",
    );
    expect(release).toHaveBeenCalledWith(true);
  });
});
