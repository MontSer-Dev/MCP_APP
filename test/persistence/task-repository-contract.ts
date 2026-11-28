// Batería de pruebas de contrato del repositorio de tareas (prueba 8 del plan): la misma batería se
// ejecuta contra la implementación en memoria y contra PostgreSQL, para garantizar que se comportan igual.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { type ChangeEvent } from "../../src/domain/audit-changes.ts";
import { type Task } from "../../src/domain/task.ts";
import { type TaskRepository } from "../../src/domain/task-repository.ts";
import { type VisibleSet } from "../../src/domain/team.ts";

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

    // Parte 10 (S2, S5): consultas por conjunto visible. PEPE y LUIS son técnicos y NADIE es el responsable.
    describe("conjunto visible", () => {
      const dia = (d: number): Date => new Date(Date.UTC(2026, 10, d, 10, 0, 0));
      const propio = (ownerId: string): VisibleSet => ({
        kind: "windows",
        windows: [{ ownerId, from: null, to: null }],
      });
      const equipoDeNadie = (from: Date | null, to: Date | null): VisibleSet => ({
        kind: "windows",
        windows: [
          { ownerId: NADIE, from: null, to: null },
          { ownerId: PEPE, from, to },
        ],
      });

      it("findActiveVisibleById: devuelve la propia y trata lo ajeno, borrado o inexistente como no encontrado", async () => {
        const mia = tarea();
        const deLuis = tarea({ ownerId: LUIS });
        const borrada = tarea({ deletedAt: dia(22) });
        for (const t of [mia, deLuis, borrada]) await repo.insert(t);

        expect(await repo.findActiveVisibleById(mia.id, propio(PEPE))).toEqual(mia);
        expect(await repo.findActiveVisibleById(deLuis.id, propio(PEPE))).toBeNull();
        expect(await repo.findActiveVisibleById(borrada.id, propio(PEPE))).toBeNull();
        expect(
          await repo.findActiveVisibleById("3f8b5a2e-6c1d-4e9a-8b7f-ffffffffffff", propio(PEPE)),
        ).toBeNull();
      });

      it("responsable de otro equipo no ve nada: no encontrada", async () => {
        const deLuis = tarea({ ownerId: LUIS });
        await repo.insert(deLuis);

        expect(await repo.findActiveVisibleById(deLuis.id, equipoDeNadie(null, null))).toBeNull();
        expect(await repo.findActiveVisible(equipoDeNadie(null, null), {}, 100)).toEqual({
          tasks: [],
          total: 0,
        });
      });

      it("con ventanas vacías no se ve nada", async () => {
        const mia = tarea();
        await repo.insert(mia);
        const vacio: VisibleSet = { kind: "windows", windows: [] };

        expect(await repo.findActiveVisibleById(mia.id, vacio)).toBeNull();
        expect(await repo.findActiveVisible(vacio, {}, 100)).toEqual({ tasks: [], total: 0 });
      });

      it("sin restricción de propietario (todos) ve las activas de cualquiera", async () => {
        const a = tarea({ ownerId: PEPE });
        const b = tarea({ ownerId: LUIS });
        const borrada = tarea({ ownerId: LUIS, deletedAt: dia(22) });
        for (const t of [a, b, borrada]) await repo.insert(t);
        const todos: VisibleSet = { kind: "all" };

        expect(await repo.findActiveVisibleById(b.id, todos)).toEqual(b);
        expect(await repo.findActiveVisibleById(borrada.id, todos)).toBeNull();
        // La base de pruebas de Postgres es compartida con otras pruebas: no se puede exigir el listado
        // exacto, pero sí que cuente al menos estas dos, que no devuelva ninguna borrada y que respete el tope.
        const lista = await repo.findActiveVisible(todos, {}, 100);
        expect(lista.total).toBeGreaterThanOrEqual(2);
        expect(lista.tasks.length).toBeLessThanOrEqual(100);
        expect(lista.tasks.every((t) => t.deletedAt === null)).toBe(true);
        expect(lista.tasks.map((t) => t.id)).not.toContain(borrada.id);
      });

      it("la ventana es [desde, hasta) sobre la fecha de creación", async () => {
        const antes = tarea({ createdAt: dia(9) });
        const enDesde = tarea({ createdAt: dia(10) });
        const dentro = tarea({ createdAt: dia(15) });
        const enHasta = tarea({ createdAt: dia(20) });
        for (const t of [antes, enDesde, dentro, enHasta]) await repo.insert(t);
        const visible = equipoDeNadie(dia(10), dia(20));

        expect(await repo.findActiveVisibleById(antes.id, visible)).toBeNull();
        expect(await repo.findActiveVisibleById(enDesde.id, visible)).toEqual(enDesde);
        expect(await repo.findActiveVisibleById(dentro.id, visible)).toEqual(dentro);
        expect(await repo.findActiveVisibleById(enHasta.id, visible)).toBeNull();
        expect((await repo.findActiveVisible(visible, {}, 100)).tasks).toEqual([enDesde, dentro]);
      });

      it("un responsable ve las tareas de un técnico solo de las fechas a su cargo", async () => {
        const previa = tarea({ createdAt: dia(5) });
        const acargo = tarea({ createdAt: dia(12) });
        const posterior = tarea({ createdAt: dia(25) });
        const suya = tarea({ ownerId: NADIE, createdAt: dia(26) });
        for (const t of [previa, acargo, posterior, suya]) await repo.insert(t);

        const page = await repo.findActiveVisible(equipoDeNadie(dia(10), dia(20)), {}, 100);

        expect(page).toEqual({ tasks: [acargo, suya], total: 2 });
      });

      it("tras un cambio de equipo, lo que veía antes del cambio no cambia", async () => {
        const antes = tarea({ createdAt: dia(12) });
        await repo.insert(antes);
        // El técnico estuvo a cargo del responsable en [10, 20); después pasa a otro.
        const visible = equipoDeNadie(dia(10), dia(20));
        const vistoAntes = await repo.findActiveVisible(visible, {}, 100);

        await repo.insert(tarea({ createdAt: dia(22) }));
        await repo.insert(tarea({ createdAt: dia(30) }));

        expect(await repo.findActiveVisible(visible, {}, 100)).toEqual(vistoAntes);
        expect(vistoAntes).toEqual({ tasks: [antes], total: 1 });
      });

      it("el técnico solo ve lo suyo", async () => {
        const mia = tarea();
        await repo.insert(mia);
        await repo.insert(tarea({ ownerId: LUIS }));
        await repo.insert(tarea({ ownerId: NADIE }));

        expect(await repo.findActiveVisible(propio(PEPE), {}, 100)).toEqual({
          tasks: [mia],
          total: 1,
        });
      });

      it("findActiveVisible: filtros, orden de creación, tope y total", async () => {
        const a = tarea({ priority: "alta" });
        const b = tarea({ priority: "baja", ownerId: NADIE });
        const c = tarea({ priority: "alta", status: "completada" });
        for (const t of [a, b, c, tarea({ ownerId: LUIS })]) await repo.insert(t);
        const visible = equipoDeNadie(null, null);

        expect(await repo.findActiveVisible(visible, {}, 100)).toEqual({
          tasks: [a, b, c],
          total: 3,
        });
        expect(await repo.findActiveVisible(visible, { priority: "alta" }, 100)).toEqual({
          tasks: [a, c],
          total: 2,
        });
        expect(
          await repo.findActiveVisible(visible, { priority: "alta", status: "pendiente" }, 100),
        ).toEqual({ tasks: [a], total: 1 });
        expect(await repo.findActiveVisible(visible, {}, 2)).toEqual({ tasks: [a, b], total: 3 });
      });

      it("findActiveVisible rechaza un tope de página menor que 1", async () => {
        await expect(repo.findActiveVisible(propio(PEPE), {}, 0)).rejects.toThrow(/tope/);
      });
    });

    // Al final de la batería: `tarea()` avanza una secuencia compartida y moverla antes haría chocar ids de
    // otras pruebas con filas de otros ficheros.
    it("findByIds devuelve las tareas pedidas de cualquier propietario (también borradas) y omite las inexistentes", async () => {
      // Identificadores aleatorios: no consumen la secuencia de `tarea()` ni chocan con otras pruebas.
      const mia = tarea({ id: crypto.randomUUID() });
      const deLuis = tarea({ id: crypto.randomUUID(), ownerId: LUIS });
      const borrada = tarea({
        id: crypto.randomUUID(),
        deletedAt: new Date(Date.UTC(2026, 10, 22)),
      });
      await repo.insert(mia);
      await repo.insert(deLuis);
      await repo.insert(borrada);
      const inexistente = "4f8b5a2e-6c1d-4e9a-8b7f-ffffffffffff";

      const found = await repo.findByIds([mia.id, deLuis.id, borrada.id, inexistente, mia.id]);

      expect(found.map((t) => t.id).sort()).toEqual([mia.id, deLuis.id, borrada.id].sort());
      expect(await repo.findByIds([])).toEqual([]);
    });
  });
}

// Contrato del cambio con su auditoría en una sola operación (S9, L18): el repositorio aplica el cambio de la
// tarea y deja su registro de auditoría en la misma transacción. Lo cumplen la versión en memoria y la de
// PostgreSQL. El `eventoQueFalla` es un evento que la auditoría rechaza (en PostgreSQL, un `resource` de más
// de 64 caracteres viola un CHECK de app.audit_changes); sirve para forzar el fallo del segundo paso.
export interface AuditedTaskFixture {
  readonly repository: TaskRepository;
  // Entradas de auditoría del actor, en orden de inserción.
  readonly auditOf: (actor: string) => Promise<readonly ChangeEvent[]>;
  readonly eventoQueFalla: (base: ChangeEvent) => ChangeEvent;
}

function eventoDeCorreccion(task: Task, extra: Partial<ChangeEvent> = {}): ChangeEvent {
  return {
    occurredAt: task.updatedAt,
    actor: task.ownerId,
    action: "corregir",
    resourceType: "tarea",
    resource: task.id,
    before: { title: task.title },
    after: { title: "Después" },
    reason: null,
    correlation: null,
    ...extra,
  };
}

export function describeAuditedTaskContract(
  nombre: string,
  crear: () => Promise<AuditedTaskFixture>,
): void {
  describe(`contrato del cambio y su auditoría en una transacción: ${nombre}`, () => {
    let fixture: AuditedTaskFixture;
    // Cada prueba usa un propietario propio: en PostgreSQL la auditoría no se limpia entre pruebas.
    let propietario: string;

    beforeEach(async () => {
      fixture = await crear();
      propietario = crypto.randomUUID();
    });

    it("aplica el cambio y deja exactamente una entrada con antes y después", async () => {
      const t = tarea({ id: crypto.randomUUID(), ownerId: propietario });
      await fixture.repository.insert(t);
      const cambiada = { ...t, title: "Después" };
      const evento = eventoDeCorreccion(t);

      expect(await fixture.repository.updateAudited(cambiada, evento)).toBe(true);

      expect(await fixture.repository.findActiveById(t.id, propietario)).toEqual(cambiada);
      expect(await fixture.auditOf(propietario)).toEqual([evento]);
    });

    it("si la auditoría falla, la tarea queda como estaba, sin entrada, y el error se propaga", async () => {
      const t = tarea({ id: crypto.randomUUID(), ownerId: propietario });
      await fixture.repository.insert(t);
      const evento = fixture.eventoQueFalla(eventoDeCorreccion(t));

      await expect(
        fixture.repository.updateAudited({ ...t, title: "Después" }, evento),
      ).rejects.toThrow();

      expect(await fixture.repository.findActiveById(t.id, propietario)).toEqual(t);
      expect(await fixture.auditOf(propietario)).toEqual([]);
    });

    it("si la tarea ya está borrada, devuelve false y no registra nada", async () => {
      const borrada = tarea({
        id: crypto.randomUUID(),
        ownerId: propietario,
        deletedAt: new Date(Date.UTC(2026, 10, 22)),
      });
      await fixture.repository.insert(borrada);

      expect(
        await fixture.repository.updateAudited(
          { ...borrada, deletedAt: null, title: "Después" },
          eventoDeCorreccion(borrada),
        ),
      ).toBe(false);

      expect(await fixture.repository.findActiveById(borrada.id, propietario)).toBeNull();
      expect(await fixture.auditOf(propietario)).toEqual([]);
    });

    it("si la tarea es de otro propietario, devuelve false y no registra nada", async () => {
      const ajena = tarea({ id: crypto.randomUUID(), ownerId: propietario });
      await fixture.repository.insert(ajena);
      const intruso = crypto.randomUUID();

      expect(
        await fixture.repository.updateAudited(
          { ...ajena, ownerId: intruso, title: "Robada" },
          eventoDeCorreccion(ajena, { actor: intruso }),
        ),
      ).toBe(false);

      expect(await fixture.repository.findActiveById(ajena.id, propietario)).toEqual(ajena);
      expect(await fixture.auditOf(intruso)).toEqual([]);
      expect(await fixture.auditOf(propietario)).toEqual([]);
    });

    it("el borrado lógico es atómico: aplicado con su entrada, y con auditoría fallida no se aplica", async () => {
      const t = tarea({ id: crypto.randomUUID(), ownerId: propietario });
      const otra = tarea({ id: crypto.randomUUID(), ownerId: propietario });
      await fixture.repository.insert(t);
      await fixture.repository.insert(otra);
      const deletedAt = new Date(Date.UTC(2026, 10, 23));
      const borrado = (x: Task) => ({ ...x, deletedAt, updatedAt: deletedAt });
      const evento = (x: Task) =>
        eventoDeCorreccion(x, {
          action: "borrar",
          occurredAt: deletedAt,
          before: { title: x.title },
          after: null,
        });

      await expect(
        fixture.repository.updateAudited(borrado(t), fixture.eventoQueFalla(evento(t))),
      ).rejects.toThrow();
      expect(await fixture.repository.findActiveById(t.id, propietario)).toEqual(t);
      expect(await fixture.auditOf(propietario)).toEqual([]);

      expect(await fixture.repository.updateAudited(borrado(otra), evento(otra))).toBe(true);
      expect(await fixture.repository.findActiveById(otra.id, propietario)).toBeNull();
      expect(await fixture.auditOf(propietario)).toEqual([evento(otra)]);
    });
  });
}

// Cierre de la Parte 13: recuento de tareas activas por cliente, sin propietarios. Todas las tareas cuentan (es un
// resumen global); las borradas no. «Vencida» = pendiente con fecha límite anterior a hoy. `clientes` entrega dos
// clientes que existen (en PostgreSQL, filas reales del catálogo por la clave foránea). Como la base se comparte
// con otros ficheros de prueba, las tareas sin cliente se comprueban por diferencia.
export function describeTaskSummaryContract(
  nombre: string,
  crear: () => Promise<TaskRepository>,
  clientes: () => Promise<readonly [string, string]>,
): void {
  describe(`contrato del resumen de tareas: ${nombre}`, () => {
    // Ids aleatorios: la numeración de `tarea` choca con filas que dejan otras baterías entre ejecuciones.
    const nueva = (cambios: Partial<Task> = {}): Task => ({
      ...tarea(),
      id: randomUUID(),
      ...cambios,
    });
    const HOY = "2026-11-28";
    let repo: TaskRepository;
    let clienteA = "";
    let clienteB = "";

    beforeEach(async () => {
      repo = await crear();
      [clienteA, clienteB] = await clientes();
    });

    const fila = (
      filas: readonly {
        clientId: string | null;
        pending: number;
        completed: number;
        overdue: number;
      }[],
      clientId: string | null,
    ) =>
      filas.find((f) => f.clientId === clientId) ?? {
        clientId,
        pending: 0,
        completed: 0,
        overdue: 0,
      };

    it("cuenta pendientes, completadas y vencidas por cliente, de todos los propietarios", async () => {
      await repo.insert(nueva({ clientId: clienteA, dueDate: "2026-11-27" }));
      await repo.insert(nueva({ clientId: clienteA, ownerId: LUIS, dueDate: "2026-11-28" }));
      await repo.insert(nueva({ clientId: clienteA, status: "completada", dueDate: "2026-01-01" }));
      await repo.insert(nueva({ clientId: clienteB, ownerId: LUIS }));

      const filas = await repo.summarizeActive(HOY);

      expect(fila(filas, clienteA)).toEqual({
        clientId: clienteA,
        pending: 2,
        completed: 1,
        overdue: 1,
      });
      expect(fila(filas, clienteB)).toEqual({
        clientId: clienteB,
        pending: 1,
        completed: 0,
        overdue: 0,
      });
    });

    it("no cuenta las borradas y cuenta aparte las tareas sin cliente", async () => {
      await repo.insert(nueva({ clientId: clienteB, deletedAt: new Date(Date.UTC(2026, 10, 22)) }));
      await repo.insert(nueva({ ownerId: NADIE }));
      await repo.insert(nueva());
      await repo.insert(nueva({ status: "completada" }));
      await repo.insert(nueva({ dueDate: "2026-11-01" }));

      const filas = await repo.summarizeActive(HOY);
      const sinCliente = fila(filas, null);

      // Las tareas sin cliente se comparten con otros ficheros de prueba: solo se exige que cuenten al menos las
      // de esta prueba. La exactitud de «no cuenta las borradas» se comprueba con el cliente B, que es solo de ella.
      expect(sinCliente.pending).toBeGreaterThanOrEqual(3);
      expect(sinCliente.completed).toBeGreaterThanOrEqual(1);
      expect(sinCliente.overdue).toBeGreaterThanOrEqual(1);
      expect(fila(filas, clienteB)).toEqual({
        clientId: clienteB,
        pending: 0,
        completed: 0,
        overdue: 0,
      });
    });

    it("el resultado no lleva propietarios ni títulos", async () => {
      await repo.insert(nueva({ clientId: clienteA, title: "Título secreto" }));

      const filas = await repo.summarizeActive(HOY);

      expect(JSON.stringify(filas)).not.toContain("Título secreto");
      expect(JSON.stringify(filas)).not.toContain(PEPE);
      for (const f of filas) {
        expect(Object.keys(f).sort()).toEqual(["clientId", "completed", "overdue", "pending"]);
      }
    });
  });
}
