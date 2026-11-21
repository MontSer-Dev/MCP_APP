// Batería de pruebas de contrato del repositorio de tareas (prueba 8 del plan): la misma batería se
// ejecuta contra la implementación en memoria y contra PostgreSQL, para garantizar que se comportan igual.
import { beforeEach, describe, expect, it } from "vitest";
import { type Task } from "../../src/domain/task.ts";
import { type TaskRepository } from "../../src/domain/task-repository.ts";

const PEPE = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const LUIS = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const NADIE = "2222aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

// Propietarios que usa esta batería: la limpieza en PostgreSQL borra solo sus filas, para no interferir
// con otros ficheros de prueba que se ejecutan en paralelo sobre la misma tabla.
export const CONTRACT_OWNERS: readonly string[] = [PEPE, LUIS, NADIE];

let secuencia = 0;
function tarea(cambios: Partial<Task> = {}): Task {
  secuencia += 1;
  const hex = secuencia.toString(16).padStart(12, "0");
  const fecha = new Date(Date.UTC(2026, 10, 21, 10, 0, secuencia));
  return {
    id: `3f8b5a2e-6c1d-4e9a-8b7f-${hex}`,
    ownerId: PEPE,
    title: `Tarea ${String(secuencia)}`,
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

export function describeTaskRepositoryContract(
  nombre: string,
  crear: () => Promise<TaskRepository>,
): void {
  describe(`contrato del repositorio de tareas: ${nombre}`, () => {
    let repo: TaskRepository;

    beforeEach(async () => {
      repo = await crear();
    });

    it("guarda una tarea y la devuelve igual, con todos sus campos", async () => {
      const t = tarea({ description: "Integral", priority: "alta", dueDate: "2026-12-01" });
      await repo.insert(t);

      expect(await repo.findActiveById(t.id, PEPE)).toEqual(t);
    });

    it("no devuelve una tarea de otro propietario, una borrada ni una inexistente", async () => {
      const deLuis = tarea({ ownerId: LUIS });
      const borrada = tarea({ deletedAt: new Date(Date.UTC(2026, 10, 22)) });
      await repo.insert(deLuis);
      await repo.insert(borrada);

      expect(await repo.findActiveById(deLuis.id, PEPE)).toBeNull();
      expect(await repo.findActiveById(borrada.id, PEPE)).toBeNull();
      expect(await repo.findActiveById(`3f8b5a2e-6c1d-4e9a-8b7f-ffffffffffff`, PEPE)).toBeNull();
    });

    it("actualiza solo una tarea activa del mismo propietario y dice si se aplicó", async () => {
      const t = tarea();
      await repo.insert(t);
      const completada = { ...t, status: "completada" as const };

      expect(await repo.update(completada)).toBe(true);
      expect(await repo.findActiveById(t.id, PEPE)).toEqual(completada);
      expect(await repo.update({ ...completada, ownerId: LUIS, title: "Robada" })).toBe(false);
      expect(await repo.findActiveById(t.id, PEPE)).toEqual(completada);
    });

    it("no actualiza una tarea borrada (no la resucita)", async () => {
      const borrada = tarea({ deletedAt: new Date(Date.UTC(2026, 10, 22)) });
      await repo.insert(borrada);

      expect(await repo.update({ ...borrada, deletedAt: null })).toBe(false);
      expect(await repo.findActiveById(borrada.id, PEPE)).toBeNull();
    });

    it("cuenta solo las tareas activas del propietario", async () => {
      await repo.insert(tarea());
      await repo.insert(tarea());
      await repo.insert(tarea({ deletedAt: new Date(Date.UTC(2026, 10, 22)) }));
      await repo.insert(tarea({ ownerId: LUIS }));

      expect(await repo.countActiveByOwner(PEPE)).toBe(2);
      expect(await repo.countActiveByOwner(NADIE)).toBe(0);
    });

    // Prueba 7 del plan (abuso): «un título con texto de inyección SQL se guarda literalmente y la tabla
    // sigue intacta».
    it("guarda literalmente un título y una descripción con inyección SQL, y la tabla sigue intacta", async () => {
      const anterior = tarea();
      await repo.insert(anterior);
      const maliciosa = tarea({
        title: "'); DROP TABLE app.tasks; --",
        description: "x' OR '1'='1",
      });

      await repo.insert(maliciosa);

      expect(await repo.findActiveById(maliciosa.id, PEPE)).toEqual(maliciosa);
      expect(await repo.findActiveById(anterior.id, PEPE)).toEqual(anterior);
      expect(await repo.countActiveByOwner(PEPE)).toBe(2);
    });

    it("inserta dentro del límite y se niega al alcanzarlo, sin contar las borradas", async () => {
      await repo.insert(tarea({ deletedAt: new Date(Date.UTC(2026, 10, 22)) }));

      expect(await repo.insertWithinLimit(tarea(), 2)).toBe(true);
      expect(await repo.insertWithinLimit(tarea(), 2)).toBe(true);
      expect(await repo.insertWithinLimit(tarea(), 2)).toBe(false);
      expect(await repo.countActiveByOwner(PEPE)).toBe(2);
    });

    // Aviso R3-001 de la revisión de la PR B: con un tope menor que 1 el total no sería fiable.
    it("rechaza un tope de página menor que 1", async () => {
      await expect(repo.findActiveByOwner(PEPE, {}, 0)).rejects.toThrow(/tope/);
    });

    it("lista las activas del propietario con filtros, en orden de creación, con tope y total", async () => {
      const a = tarea({ priority: "alta" });
      const b = tarea({ priority: "baja" });
      const c = tarea({ priority: "alta", status: "completada" });
      for (const t of [a, b, c, tarea({ ownerId: LUIS }), tarea({ deletedAt: new Date() })]) {
        await repo.insert(t);
      }

      expect(await repo.findActiveByOwner(PEPE, {}, 100)).toEqual({ tasks: [a, b, c], total: 3 });
      expect(await repo.findActiveByOwner(PEPE, { priority: "alta" }, 100)).toEqual({
        tasks: [a, c],
        total: 2,
      });
      expect(
        await repo.findActiveByOwner(PEPE, { priority: "alta", status: "pendiente" }, 100),
      ).toEqual({ tasks: [a], total: 1 });
      expect(await repo.findActiveByOwner(PEPE, {}, 2)).toEqual({ tasks: [a, b], total: 3 });
      expect(await repo.findActiveByOwner(NADIE, {}, 100)).toEqual({ tasks: [], total: 0 });
    });
  });
}
