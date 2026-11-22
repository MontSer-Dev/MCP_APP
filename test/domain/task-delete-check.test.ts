// Parte 5, C6: antes de emitir un permiso de borrado, la capa MCP pregunta al dominio si el sujeto puede borrar
// esa tarea. La comprobación usa la acción «borrar» de la política central y la misma búsqueda por propietario
// que las demás operaciones; no cambia la tarea.
import { describe, expect, it } from "vitest";
import type { TaskAuthorizer } from "../../src/domain/authorization.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { ownerOnlyPolicy } from "../../src/security/authorization.ts";

const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

const sinBorrar: TaskAuthorizer = {
  authorize: (subject, action) =>
    action === "borrar" ? { allowed: false } : ownerOnlyPolicy.authorize(subject, action),
};

async function escenario(authorizer: TaskAuthorizer = ownerOnlyPolicy) {
  const repository = new InMemoryTaskRepository();
  const propia = await createTaskService({ authorizer: ownerOnlyPolicy, repository }).createTask(
    ANA,
    { title: "Tarea de Ana" },
  );
  return { service: createTaskService({ authorizer, repository }), propia };
}

describe("C6: comprobación previa al borrado", () => {
  it("con permiso de borrar, devuelve la tarea y no la cambia", async () => {
    const { service, propia } = await escenario();

    const tarea = await service.checkDelete(ANA, propia.id);

    expect(tarea.id).toBe(propia.id);
    expect((await service.getTask(ANA, propia.id)).deletedAt).toBeNull();
  });

  it("si la política revoca «borrar», responde no_autorizado", async () => {
    const { service, propia } = await escenario(sinBorrar);

    await expect(service.checkDelete(ANA, propia.id)).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });

  it("una tarea de otro propietario responde no_encontrada", async () => {
    const { service, propia } = await escenario();

    await expect(service.checkDelete(OTRO, propia.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
  });
});
