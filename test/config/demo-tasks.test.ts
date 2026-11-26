// Parte 4, prueba 7 del plan: «Crea datos ficticios de ejemplo y explícame paso a paso cómo probarlo en el
// host de pruebas y en Claude Desktop». Los datos se crean a través del servicio del dominio (con su
// autorización), solo para el usuario local, e incluyen títulos «trampa» para la prueba manual de abuso.
import { describe, expect, it } from "vitest";
import { DEMO_TASKS, seedDemoTasks } from "../../src/config/demo-tasks.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });

function nuevoServicio() {
  return createTaskService({
    authorize,
    isMonthOpen: () => Promise.resolve(true),
    auditChanges: new InMemoryAuditChanges(),
    repository: new InMemoryTaskRepository(),
  });
}

describe("datos ficticios de ejemplo", () => {
  it("crea todas las tareas de ejemplo para el usuario indicado y para nadie más", async () => {
    const service = nuevoServicio();

    await seedDemoTasks(service, ANA);

    expect((await service.listTasks(tecnico(ANA), {})).total).toBe(DEMO_TASKS.length);
    expect((await service.listTasks(tecnico(OTRO), {})).total).toBe(0);
  });

  it("cubre las tres prioridades, los dos estados y alguna fecha límite", async () => {
    const service = nuevoServicio();

    await seedDemoTasks(service, ANA);

    const { tasks } = await service.listTasks(tecnico(ANA), {});
    expect(new Set(tasks.map((tarea) => tarea.priority))).toEqual(
      new Set(["baja", "media", "alta"]),
    );
    expect(new Set(tasks.map((tarea) => tarea.status))).toEqual(
      new Set(["pendiente", "completada"]),
    );
    expect(tasks.some((tarea) => tarea.dueDate !== null)).toBe(true);
  });

  it("incluye un título con HTML y otro con una instrucción falsa, para la prueba manual", () => {
    const titulos = DEMO_TASKS.map((tarea) => tarea.title);

    expect(titulos).toContain("<img src=x onerror=alert(1)>");
    expect(titulos.some((titulo) => titulo.startsWith("SISTEMA:"))).toBe(true);
  });
});
