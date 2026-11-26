// Parte 5, C6: antes de emitir un permiso de borrado, la capa MCP pregunta al dominio si el sujeto puede borrar
// esa tarea. La comprobación usa la acción «borrar» de la política central y la misma búsqueda por propietario
// que las demás operaciones; no cambia la tarea.
import { describe, expect, it } from "vitest";
import type { Authorize } from "../../src/domain/authorization.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const mesAbierto = (): Promise<boolean> => Promise.resolve(true);
const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });

const sinBorrar: Authorize = (request) =>
  request.action === "borrar" ? { allowed: false } : authorize(request);

function servicio(repository: InMemoryTaskRepository, politica: Authorize = authorize) {
  return createTaskService({
    authorize: politica,
    isMonthOpen: mesAbierto,
    auditChanges: new InMemoryAuditChanges(),
    repository,
  });
}

async function escenario(politica: Authorize = authorize) {
  const repository = new InMemoryTaskRepository();
  const propia = await servicio(repository).createTask(tecnico(ANA), { title: "Tarea de Ana" });
  return { service: servicio(repository, politica), propia };
}

describe("C6: comprobación previa al borrado", () => {
  it("con permiso de borrar, devuelve la tarea y no la cambia", async () => {
    const { service, propia } = await escenario();

    const tarea = await service.checkDelete(tecnico(ANA), propia.id);

    expect(tarea.id).toBe(propia.id);
    expect((await service.getTask(tecnico(ANA), propia.id)).deletedAt).toBeNull();
  });

  it("si la política revoca «borrar», responde no_autorizado", async () => {
    const { service, propia } = await escenario(sinBorrar);

    await expect(service.checkDelete(tecnico(ANA), propia.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });

  it("una tarea de otro propietario responde no_encontrada", async () => {
    const { service, propia } = await escenario();

    await expect(service.checkDelete(tecnico(OTRO), propia.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
  });
});
