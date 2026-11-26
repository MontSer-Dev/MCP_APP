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
      tarea({ ownerId: "22222222-2222-4222-8222-222222222222", title: "Otro", id: "t-2" }),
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
