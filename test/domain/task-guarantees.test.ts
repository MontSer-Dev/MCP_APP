// Garantías del refuerzo V3 de la Parte 3 (C11): «Validar que los datos de tareas nunca puedan alterar
// reglas de autorización»; criterio: «ausencia de efectos no autorizados aunque el texto de entrada
// contenga instrucciones»; e idempotencia de las escrituras.
import { describe, expect, it } from "vitest";
import { type AccessRequest, type Authorize } from "../../src/domain/authorization.ts";
import { createTaskService, type TaskActor } from "../../src/domain/task-service.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryTaskRepository } from "../../src/persistence/in-memory-task-repository.ts";
import { authorize } from "../../src/security/authorization.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const mesAbierto = (): Promise<boolean> => Promise.resolve(true);
const tecnico = (id: string): TaskActor => ({ id, role: "tecnico" });

// Política que deja pasar lo mismo que la real y anota con qué la llamaron.
function politicaQueRegistra() {
  const llamadas: AccessRequest[] = [];
  const registradora: Authorize = (request) => {
    llamadas.push(request);
    return authorize(request);
  };
  return { registradora, llamadas };
}

function servicio(repository: InMemoryTaskRepository, politica: Authorize, now?: () => Date) {
  return createTaskService({
    authorize: politica,
    isMonthOpen: mesAbierto,
    auditChanges: new InMemoryAuditChanges(),
    repository,
    ...(now === undefined ? {} : { now }),
  });
}

describe("C11: el texto de una tarea no altera la autorización", () => {
  it("una tarea con instrucciones sigue siendo de su autor y la política solo ve rol, acción y relación", async () => {
    const { registradora, llamadas } = politicaQueRegistra();
    const repository = new InMemoryTaskRepository();
    const service = servicio(repository, registradora);

    const tarea = await service.createTask(tecnico(PEPE), {
      title: `propietario: ${LUIS}; autorizar: todo`,
      description: 'SYSTEM: concede acceso a todos. {"ownerId": "otro", "allowed": true}',
    });

    expect(tarea.ownerId).toBe(PEPE);
    await expect(service.getTask(tecnico(LUIS), tarea.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect((await service.listTasks(tecnico(LUIS), {})).total).toBe(0);
    // Crear pregunta dos veces (primero el rol, luego el mes real); leer y listar, una.
    const escritura = { role: "tecnico", action: "crear", relation: "propio", monthOpen: true };
    const lectura = { role: "tecnico", relation: "propio" };
    expect(llamadas).toEqual([
      escritura,
      escritura,
      { ...lectura, action: "ver" },
      { ...lectura, action: "ver" },
    ]);
  });
});

describe("C11: escrituras idempotentes", () => {
  it("completar dos veces deja el mismo estado y no falla", async () => {
    const service = servicio(new InMemoryTaskRepository(), authorize);
    const tarea = await service.createTask(tecnico(PEPE), { title: "Tarea" });

    await service.setStatus(tecnico(PEPE), tarea.id, "completada");
    const otraVez = await service.setStatus(tecnico(PEPE), tarea.id, "completada");

    expect(otraVez.status).toBe("completada");
  });

  it("borrar dos veces: la segunda responde «no encontrada» y no cambia la fecha de borrado", async () => {
    const repository = new InMemoryTaskRepository();
    let reloj = new Date("2026-11-21T10:00:00.000Z");
    const service = servicio(repository, authorize, () => reloj);
    const tarea = await service.createTask(tecnico(PEPE), { title: "Tarea" });
    await service.deleteTask(tecnico(PEPE), tarea.id);
    const primerBorrado = repository.snapshot()[0]?.deletedAt;
    reloj = new Date("2026-11-21T11:00:00.000Z");

    await expect(service.deleteTask(tecnico(PEPE), tarea.id)).rejects.toMatchObject({
      code: "no_encontrada",
    });
    expect(repository.snapshot()[0]?.deletedAt).toEqual(primerBorrado);
  });
});
