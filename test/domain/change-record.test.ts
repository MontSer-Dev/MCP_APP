// Parte 10, T6 (S4): «Cada corrección deja un registro de auditoría con valor anterior y nuevo.» Las
// funciones puras que construyen esos valores guardan solo los campos auditables que cambian y nunca el
// propietario. Datos sintéticos.
import { describe, expect, it } from "vitest";
import { taskChange, taskDeletion } from "../../src/domain/change-record.ts";
import type { Task } from "../../src/domain/task.ts";

const tarea = (extra: Partial<Task> = {}): Task => ({
  id: "t-1",
  ownerId: "3c5e7a21-9b4d-4f68-a1c3-0d2e8f6b7a94",
  title: "Revisar informe",
  description: "Detalle sintético",
  priority: "media",
  status: "pendiente",
  dueDate: "2026-12-01",
  createdAt: new Date("2026-11-01T10:00:00.000Z"),
  updatedAt: new Date("2026-11-01T10:00:00.000Z"),
  deletedAt: null,
  ...extra,
});

describe("taskChange", () => {
  it("devuelve solo los campos que cambian, con valor anterior y nuevo", () => {
    const antes = tarea();
    const despues = tarea({ title: "Revisar informe final", priority: "alta" });

    expect(taskChange(antes, despues)).toEqual({
      before: { title: "Revisar informe", priority: "media" },
      after: { title: "Revisar informe final", priority: "alta" },
    });
  });

  it("registra el vaciado de la descripción y de la fecha como null", () => {
    const resultado = taskChange(tarea(), tarea({ description: null, dueDate: null }));

    expect(resultado).toEqual({
      before: { description: "Detalle sintético", dueDate: "2026-12-01" },
      after: { description: null, dueDate: null },
    });
  });

  it("registra el cambio de estado", () => {
    expect(taskChange(tarea(), tarea({ status: "completada" }))).toEqual({
      before: { status: "pendiente" },
      after: { status: "completada" },
    });
  });

  it("devuelve null si ningún campo auditable cambia", () => {
    expect(
      taskChange(tarea(), tarea({ updatedAt: new Date("2026-11-02T00:00:00.000Z") })),
    ).toBeNull();
  });

  it("nunca incluye el propietario ni otros datos, aunque cambien", () => {
    const resultado = taskChange(
      tarea(),
      tarea({ ownerId: "e9b2d6f4-3a1c-4c78-9f25-1d8a4b7c6e03", title: "Otro", id: "t-2" }),
    );

    expect(resultado).toEqual({ before: { title: "Revisar informe" }, after: { title: "Otro" } });
    expect(JSON.stringify(resultado)).not.toContain("2222");
    expect(JSON.stringify(resultado)).not.toContain("ownerId");
  });
});

describe("taskDeletion", () => {
  it("guarda los valores auditables anteriores y ningún valor nuevo", () => {
    expect(taskDeletion(tarea())).toEqual({
      before: {
        title: "Revisar informe",
        description: "Detalle sintético",
        priority: "media",
        status: "pendiente",
        dueDate: "2026-12-01",
      },
      after: null,
    });
  });

  it("no incluye el propietario", () => {
    expect(JSON.stringify(taskDeletion(tarea()))).not.toContain("ownerId");
    expect(JSON.stringify(taskDeletion(tarea()))).not.toContain("1111");
  });
});

// Parte 12 (S5): los vínculos con el catálogo son valores anterior y nuevo de la auditoría.
describe("taskChange con cliente, subcliente, presupuesto, proyecto y bloque", () => {
  const CLIENTE = "c4a7e1d2-5b3f-4a96-8d10-7e2f9b6c3a58";
  const OTRO = "e9b2d6f4-3a1c-4c78-9f25-1d8a4b7c6e03";

  it("registra el vínculo nuevo con anterior null cuando la tarea no tenía ninguno", () => {
    expect(taskChange(tarea(), tarea({ clientId: CLIENTE, projectId: OTRO }))).toEqual({
      before: { clientId: null, projectId: null },
      after: { clientId: CLIENTE, projectId: OTRO },
    });
  });

  it("registra el cambio y el vaciado de un vínculo", () => {
    const antes = tarea({ clientId: CLIENTE, blockId: OTRO });
    const despues = tarea({ clientId: OTRO });

    expect(taskChange(antes, despues)).toEqual({
      before: { clientId: CLIENTE, blockId: OTRO },
      after: { clientId: OTRO, blockId: null },
    });
  });

  it("no registra nada si los vínculos siguen igual (ausente equivale a null)", () => {
    expect(taskChange(tarea(), tarea({ clientId: undefined }))).toBeNull();
  });

  it("el borrado incluye los vínculos que la tarea tenía", () => {
    const resultado = taskDeletion(tarea({ budgetId: OTRO, clientId: CLIENTE }));

    expect(resultado.before).toMatchObject({ clientId: CLIENTE, budgetId: OTRO });
  });

  it("el borrado de una tarea sin vínculos sigue sin llevarlos (comportamiento previo)", () => {
    const { before } = taskDeletion(tarea());

    expect(Object.keys(before).sort()).toEqual(
      ["description", "dueDate", "priority", "status", "title"].sort(),
    );
  });
});
