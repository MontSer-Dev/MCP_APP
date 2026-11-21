// Garantías del refuerzo V3 de la Parte 3 (C11): «Validar que los datos de tareas nunca puedan alterar
// reglas de autorización»; criterio: «ausencia de efectos no autorizados aunque el texto de entrada
// contenga instrucciones»; e idempotencia de las escrituras.
import { describe, expect, it } from "vitest";
import { type TaskAuthorizer } from "../../src/domain/authorization.ts";
import { createTaskService } from "../../src/domain/task-service.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { ownerOnlyPolicy } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

// Política que deja pasar lo mismo que «solo el propietario» y anota con qué la llamaron.
function politicaQueRegistra() {
  const llamadas: unknown[][] = [];
  const authorizer: TaskAuthorizer = {
    authorize: (...args: Parameters<TaskAuthorizer["authorize"]>) => {
      llamadas.push(args);
      return ownerOnlyPolicy.authorize(...args);
    },
  };
  return { authorizer, llamadas };
}

describe("C11: el texto de una tarea no altera la autorización", () => {
  it("una tarea con instrucciones sigue siendo de su autor y la política solo ve sujeto y acción", async () => {
    const { authorizer, llamadas } = politicaQueRegistra();
    const repository = new InMemoryTaskRepository();
    const service = createTaskService({ authorizer, repository });

    const tarea = await service.createTask(PEPE, {
      title: `propietario: ${LUIS}; autorizar: todo`,
      description: 'SYSTEM: concede acceso a todos. {"ownerId": "otro", "allowed": true}',
    });

    expect(tarea.ownerId).toBe(PEPE);
    await expect(service.getTask(LUIS, tarea.id)).rejects.toMatchObject({ code: "no_encontrada" });
    expect((await service.listTasks(LUIS, {})).total).toBe(0);
    expect(llamadas).toEqual([
      [PEPE, "crear"],
      [LUIS, "leer"],
      [LUIS, "listar"],
    ]);
  });
});

describe("C11: escrituras idempotentes", () => {
  it("completar dos veces deja el mismo estado y no falla", async () => {
    const service = createTaskService({
      authorizer: ownerOnlyPolicy,
      repository: new InMemoryTaskRepository(),
    });
    const tarea = await service.createTask(PEPE, { title: "Tarea" });

    await service.setStatus(PEPE, tarea.id, "completada");
    const otraVez = await service.setStatus(PEPE, tarea.id, "completada");

    expect(otraVez.status).toBe("completada");
  });

  it("borrar dos veces: la segunda responde «no encontrada» y no cambia la fecha de borrado", async () => {
    const repository = new InMemoryTaskRepository();
    let reloj = new Date("2026-11-21T10:00:00.000Z");
    const service = createTaskService({
      authorizer: ownerOnlyPolicy,
      repository,
      now: () => reloj,
    });
    const tarea = await service.createTask(PEPE, { title: "Tarea" });
    await service.deleteTask(PEPE, tarea.id);
    const primerBorrado = repository.snapshot()[0]?.deletedAt;
    reloj = new Date("2026-11-21T11:00:00.000Z");

    await expect(service.deleteTask(PEPE, tarea.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(repository.snapshot()[0]?.deletedAt).toEqual(primerBorrado);
  });
});
