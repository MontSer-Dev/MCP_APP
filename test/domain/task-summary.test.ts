// Cierre de la Parte 13: servicio del resumen de tareas (recuento por estado y por cliente, sin técnicos; D2).
// Pregunta a la función de autorización real con la acción `resumen_tareas`: solo Dirección y Administración.
// Datos sintéticos y repositorio en memoria.
import { describe, expect, it } from "vitest";
import type { Role } from "../../src/domain/authorization.ts";
import type { Task } from "../../src/domain/task.ts";
import { createTaskSummaryService } from "../../src/domain/task-summary.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CLIENTE_A = "9a1b2c3d-1111-4222-8333-aaaaaaaaaa01";
const CLIENTE_B = "9a1b2c3d-1111-4222-8333-aaaaaaaaaa02";
// Sábado 2026-11-28 en Madrid (10:00 UTC).
const AHORA = new Date(Date.UTC(2026, 10, 28, 10, 0));

let secuencia = 0;
function tarea(cambios: Partial<Task> = {}): Task {
  secuencia += 1;
  const fecha = new Date(Date.UTC(2026, 10, 1, 8, 0, secuencia));
  return {
    id: `3f8b5a2e-6c1d-4e9a-8b7f-${secuencia.toString(16).padStart(12, "0")}`,
    ownerId: PEPE,
    title: `Título confidencial ${String(secuencia)}`,
    description: null,
    priority: "media",
    status: "pendiente",
    dueDate: null,
    createdAt: fecha,
    updatedAt: fecha,
    deletedAt: null,
    ...cambios,
  };
}

async function escenario() {
  const tasks = new InMemoryTaskRepository();
  await tasks.insert(tarea({ clientId: CLIENTE_A, dueDate: "2026-11-27" }));
  await tasks.insert(tarea({ clientId: CLIENTE_A, ownerId: LUIS, dueDate: "2026-11-28" }));
  await tasks.insert(tarea({ clientId: CLIENTE_A, status: "completada", dueDate: "2026-01-01" }));
  await tasks.insert(tarea({ clientId: CLIENTE_B, ownerId: LUIS }));
  await tasks.insert(tarea({ ownerId: LUIS, dueDate: "2026-11-01" }));
  await tasks.insert(tarea({ clientId: CLIENTE_B, deletedAt: new Date(Date.UTC(2026, 10, 20)) }));
  const servicio = createTaskSummaryService({ authorize, tasks, now: () => AHORA });
  return { servicio, tasks };
}

const actor = (role: Role | null) => ({ id: PEPE, role });

describe("resumen de tareas: quién puede pedirlo", () => {
  it.each(["direccion", "administracion"] as const)("%s recibe el resumen", async (role) => {
    const { servicio } = await escenario();

    const resumen = await servicio.summary(actor(role));

    expect(resumen.pending).toBe(4);
    expect(resumen.completed).toBe(1);
    expect(resumen.overdue).toBe(2);
  });

  it.each(["tecnico", "responsable", null] as const)(
    "%s recibe no autorizado y no se consulta ninguna tarea",
    async (role) => {
      const { tasks } = await escenario();
      let consultas = 0;
      const espiado = {
        summarizeActive: (hoy: string) => {
          consultas += 1;
          return tasks.summarizeActive(hoy);
        },
      };
      const servicio = createTaskSummaryService({ authorize, tasks: espiado, now: () => AHORA });

      await expect(servicio.summary(actor(role))).rejects.toThrow(
        "No tienes permiso para esta operación.",
      );
      expect(consultas).toBe(0);
    },
  );
});

describe("resumen de tareas: contenido", () => {
  it("agrupa por cliente con las tareas sin cliente en su propia fila, la más numerosa primero", async () => {
    const { servicio } = await escenario();

    const { byClient } = await servicio.summary(actor("direccion"));

    expect(byClient).toEqual([
      { clientId: CLIENTE_A, pending: 2, completed: 1 },
      { clientId: CLIENTE_B, pending: 1, completed: 0 },
      { clientId: null, pending: 1, completed: 0 },
    ]);
  });

  it("las vencidas son las pendientes con fecha anterior a hoy en Madrid (no cuenta la de hoy)", async () => {
    const { servicio } = await escenario();

    expect((await servicio.summary(actor("administracion"))).overdue).toBe(2);
  });

  it("a las 23:30 UTC del 27 ya es 28 en Madrid, y la tarea del 27 está vencida", async () => {
    const { tasks } = await escenario();
    const servicio = createTaskSummaryService({
      authorize,
      tasks,
      now: () => new Date(Date.UTC(2026, 10, 27, 23, 30)),
    });

    expect((await servicio.summary(actor("direccion"))).overdue).toBe(2);
  });

  it("no incluye propietarios ni títulos", async () => {
    const { servicio } = await escenario();

    const texto = JSON.stringify(await servicio.summary(actor("direccion")));

    expect(texto).not.toContain("confidencial");
    expect(texto).not.toContain(PEPE);
    expect(texto).not.toContain(LUIS);
  });

  it("sin tareas devuelve ceros y ninguna fila", async () => {
    const servicio = createTaskSummaryService({
      authorize,
      tasks: new InMemoryTaskRepository(),
      now: () => AHORA,
    });

    expect(await servicio.summary(actor("direccion"))).toEqual({
      pending: 0,
      completed: 0,
      overdue: 0,
      byClient: [],
    });
  });
});
