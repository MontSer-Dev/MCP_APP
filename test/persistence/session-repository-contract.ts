// Contrato común del repositorio de sesiones de trabajo (Parte 12, T2 y T7): lo cumplen la versión en memoria y
// la de PostgreSQL. Datos sintéticos. Cada prueba usa un propietario propio (uuid aleatorio) porque en
// PostgreSQL las filas no se limpian entre pruebas.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ChangeEvent } from "../../src/domain/audit-changes.ts";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import type { SessionRepository } from "../../src/domain/sessions/session-repository.ts";

export interface SessionRepositoryFixture {
  readonly repository: SessionRepository;
  // Crea una tarea que existe para el adaptador (en PostgreSQL, con fila en app.tasks) y devuelve su id.
  readonly newTaskId: () => Promise<string>;
  readonly auditOf: (actor: string) => Promise<readonly ChangeEvent[]>;
  // Un evento que el registro de auditoría rechazará, para forzar el fallo del segundo paso.
  readonly eventoQueFalla: (base: ChangeEvent) => ChangeEvent;
}

const T0 = new Date("2026-11-20T09:00:00.000Z");
const hora = (h: number, m = 0): Date => new Date(T0.getTime() + (h * 60 + m) * 60_000);

function sesion(ownerId: string, taskId: string, over: Partial<WorkSession> = {}): WorkSession {
  return {
    id: randomUUID(),
    taskId,
    ownerId,
    startedAt: hora(0),
    endedAt: null,
    createdAt: hora(0),
    updatedAt: hora(0),
    deletedAt: null,
    ...over,
  };
}

function evento(actor: string, session: WorkSession, over: Partial<ChangeEvent> = {}): ChangeEvent {
  return {
    occurredAt: hora(5),
    actor,
    action: "corregir",
    resourceType: "sesion",
    resource: session.id,
    before: { endedAt: null },
    after: { endedAt: hora(2).toISOString() },
    reason: null,
    correlation: null,
    ...over,
  };
}

export function sessionRepositoryContract(nuevo: () => Promise<SessionRepositoryFixture>) {
  describe("contrato del repositorio de sesiones", () => {
    it("iniciar guarda la sesión abierta y se puede leer por id, por tarea y entre las abiertas", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const s = sesion(owner, await newTaskId());

      const result = await repository.startWithinLimit(s, 2);

      expect(result).toEqual({ kind: "started", session: s });
      expect(await repository.findActiveById(s.id, owner)).toEqual(s);
      expect(await repository.findOpenByTask(s.taskId, owner)).toEqual(s);
      expect(await repository.findOpenByOwner(owner)).toEqual([s]);
    });

    it("taskIdsWithSessions dice qué tareas se han empezado alguna vez: cuentan las cerradas, no las anuladas ni las ajenas", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const abierta = await newTaskId();
      const cerrada = await newTaskId();
      const anulada = await newTaskId();
      const sinEmpezar = await newTaskId();
      await repository.startWithinLimit(sesion(owner, abierta), 5);
      const paraCerrar = sesion(owner, cerrada);
      await repository.startWithinLimit(paraCerrar, 5);
      await repository.close({ ...paraCerrar, endedAt: hora(2), updatedAt: hora(2) });
      const paraAnular = sesion(owner, anulada);
      await repository.startWithinLimit(paraAnular, 5);
      await repository.deleteAudited(
        { ...paraAnular, deletedAt: hora(3), updatedAt: hora(3) },
        evento(owner, paraAnular, { action: "borrar", before: null, after: null }),
      );

      const conSesion = await repository.taskIdsWithSessions(owner, [
        abierta,
        cerrada,
        anulada,
        sinEmpezar,
      ]);

      expect([...conSesion].sort()).toEqual([abierta, cerrada].sort());
      expect(await repository.taskIdsWithSessions(randomUUID(), [abierta, cerrada])).toEqual(
        new Set(),
      );
      expect(await repository.taskIdsWithSessions(owner, [])).toEqual(new Set());
    });

    it("iniciar una tarea que ya tiene sesión abierta devuelve la existente y no crea otra fila", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const taskId = await newTaskId();
      const primera = sesion(owner, taskId);
      await repository.startWithinLimit(primera, 2);

      const result = await repository.startWithinLimit(sesion(owner, taskId), 2);

      expect(result).toEqual({ kind: "existing", session: primera });
      expect(await repository.findOpenByOwner(owner)).toEqual([primera]);
    });

    it("rechaza la tercera sesión abierta del técnico (`limit`) y no la guarda", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);
      await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);
      const tercera = sesion(owner, await newTaskId());

      expect(await repository.startWithinLimit(tercera, 2)).toEqual({ kind: "limit" });
      expect(await repository.findActiveById(tercera.id, owner)).toBeNull();
      expect(await repository.findOpenByOwner(owner)).toHaveLength(2);
    });

    it("el límite es por técnico: otro técnico puede iniciar sus dos", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const otro = randomUUID();
      await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);
      await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);

      const result = await repository.startWithinLimit(sesion(otro, await newTaskId()), 2);

      expect(result.kind).toBe("started");
    });

    it("las sesiones cerradas no cuentan para el límite", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const a = sesion(owner, await newTaskId());
      await repository.startWithinLimit(a, 2);
      await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);
      await repository.close({ ...a, endedAt: hora(1), updatedAt: hora(1) });

      const result = await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);

      expect(result.kind).toBe("started");
    });

    it("no devuelve sesiones de otro propietario (por id ni por tarea)", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const s = sesion(owner, await newTaskId());
      await repository.startWithinLimit(s, 2);

      expect(await repository.findActiveById(s.id, randomUUID())).toBeNull();
      expect(await repository.findOpenByTask(s.taskId, randomUUID())).toBeNull();
      expect(await repository.findOpenByOwner(randomUUID())).toEqual([]);
    });

    it("cerrar guarda el fin; cerrar otra vez no cambia nada y devuelve false", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const s = sesion(owner, await newTaskId());
      await repository.startWithinLimit(s, 2);
      const cerrada = { ...s, endedAt: hora(2), updatedAt: hora(2) };

      expect(await repository.close(cerrada)).toBe(true);
      expect(await repository.close({ ...cerrada, endedAt: hora(3) })).toBe(false);

      expect(await repository.findActiveById(s.id, owner)).toEqual(cerrada);
      expect(await repository.findOpenByTask(s.taskId, owner)).toBeNull();
    });

    it("no cierra la sesión de otro propietario", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const s = sesion(owner, await newTaskId());
      await repository.startWithinLimit(s, 2);

      const ajena = { ...s, ownerId: randomUUID(), endedAt: hora(2) };

      expect(await repository.close(ajena)).toBe(false);
      expect(await repository.findOpenByTask(s.taskId, owner)).toEqual(s);
    });

    it("tras cerrar, la misma tarea puede iniciar una sesión nueva", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const s = sesion(owner, await newTaskId());
      await repository.startWithinLimit(s, 2);
      await repository.close({ ...s, endedAt: hora(1), updatedAt: hora(1) });

      const result = await repository.startWithinLimit(
        sesion(owner, s.taskId, { startedAt: hora(2) }),
        2,
      );

      expect(result.kind).toBe("started");
    });

    describe("findByOwnerBetween", () => {
      it("devuelve las sesiones que coinciden con el intervalo [from, to), ordenadas, sin las anuladas", async () => {
        const { repository, newTaskId } = await nuevo();
        const owner = randomUUID();
        const task = await newTaskId();
        const antes = sesion(owner, task, { startedAt: hora(0), endedAt: hora(1) });
        const dentro = sesion(owner, task, { startedAt: hora(2), endedAt: hora(3) });
        const cruza = sesion(owner, task, { startedAt: hora(3, 30), endedAt: hora(6) });
        const abierta = sesion(owner, await newTaskId(), { startedAt: hora(4) });
        const despues = sesion(owner, task, { startedAt: hora(5), endedAt: hora(6) });
        const anulada = sesion(owner, task, { startedAt: hora(2), endedAt: hora(3) });
        for (const s of [antes, dentro, cruza, abierta, despues, anulada]) {
          await repository.startWithinLimit({ ...s, endedAt: null }, 99);
          if (s.endedAt !== null) await repository.close(s);
        }
        await repository.deleteAudited(
          { ...anulada, deletedAt: hora(9), updatedAt: hora(9) },
          evento(owner, anulada, { action: "borrar", before: null, after: null }),
        );

        const result = await repository.findByOwnerBetween(owner, hora(1), hora(5));

        // `antes` termina justo en `from` y `despues` empieza justo en `to`: ninguna coincide.
        expect(result.map((s) => s.id)).toEqual([dentro.id, cruza.id, abierta.id]);
      });

      it("no mezcla sesiones de otros propietarios", async () => {
        const { repository, newTaskId } = await nuevo();
        const owner = randomUUID();
        await repository.startWithinLimit(sesion(owner, await newTaskId()), 2);

        expect(await repository.findByOwnerBetween(randomUUID(), hora(-1), hora(9))).toEqual([]);
      });
    });

    describe("corregir (correctWithinLimit)", () => {
      it("guarda el cambio y su auditoría juntos", async () => {
        const { repository, newTaskId, auditOf } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);
        const corregida = { ...s, endedAt: hora(2), updatedAt: hora(5) };

        const result = await repository.correctWithinLimit(corregida, evento(owner, s), 2);

        expect(result).toBe("applied");
        expect(await repository.findActiveById(s.id, owner)).toEqual(corregida);
        const auditoria = await auditOf(owner);
        expect(auditoria).toHaveLength(1);
        expect(auditoria[0]).toMatchObject({
          action: "corregir",
          resourceType: "sesion",
          resource: s.id,
        });
      });

      it("rechaza con `limit` si dejaría más de 2 simultáneas y no guarda ni audita nada", async () => {
        const { repository, newTaskId, auditOf } = await nuevo();
        const owner = randomUUID();
        const a = sesion(owner, await newTaskId(), { startedAt: hora(0) });
        const b = sesion(owner, await newTaskId(), { startedAt: hora(0) });
        const c = sesion(owner, await newTaskId(), { startedAt: hora(2) });
        await repository.startWithinLimit(a, 2);
        await repository.startWithinLimit(b, 2);
        await repository.startWithinLimit(c, 99);
        await repository.close({ ...a, endedAt: hora(1) });
        await repository.close({ ...b, endedAt: hora(1) });
        // `c` (abierta desde la hora 2) pasa a empezar en la hora 0: coincidiría con `a` y `b`.
        const movida = { ...c, startedAt: hora(0, 30), updatedAt: hora(5) };

        const result = await repository.correctWithinLimit(movida, evento(owner, c), 2);

        expect(result).toBe("limit");
        expect(await repository.findActiveById(c.id, owner)).toEqual(c);
        expect(await auditOf(owner)).toEqual([]);
      });

      it("acepta la corrección que deja justo 2 simultáneas", async () => {
        const { repository, newTaskId } = await nuevo();
        const owner = randomUUID();
        const a = sesion(owner, await newTaskId(), { startedAt: hora(0) });
        const b = sesion(owner, await newTaskId(), { startedAt: hora(2) });
        await repository.startWithinLimit(a, 2);
        await repository.close({ ...a, endedAt: hora(3) });
        await repository.startWithinLimit(b, 2);

        const result = await repository.correctWithinLimit(
          { ...b, startedAt: hora(1), updatedAt: hora(5) },
          evento(owner, b),
          2,
        );

        expect(result).toBe("applied");
      });

      it("`not_found` si la sesión no es del propietario o ya está anulada, sin auditar", async () => {
        const { repository, newTaskId, auditOf } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);
        const ajena = { ...s, ownerId: randomUUID(), endedAt: hora(2) };
        const ajenaActor = ajena.ownerId;

        expect(await repository.correctWithinLimit(ajena, evento(ajenaActor, s), 2)).toBe(
          "not_found",
        );
        expect(await auditOf(ajenaActor)).toEqual([]);
        expect(await repository.findOpenByTask(s.taskId, owner)).toEqual(s);
      });

      it("si falla la auditoría no se aplica el cambio y el error se propaga", async () => {
        const { repository, newTaskId, eventoQueFalla } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);

        await expect(
          repository.correctWithinLimit(
            { ...s, endedAt: hora(2) },
            eventoQueFalla(evento(owner, s)),
            2,
          ),
        ).rejects.toThrow();

        expect(await repository.findActiveById(s.id, owner)).toEqual(s);
      });
    });

    describe("anular (deleteAudited)", () => {
      it("marca la sesión como borrada, la deja de devolver y audita la anulación", async () => {
        const { repository, newTaskId, auditOf } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);
        const anulada = { ...s, deletedAt: hora(5), updatedAt: hora(5) };

        const ok = await repository.deleteAudited(
          anulada,
          evento(owner, s, { action: "borrar", after: null }),
        );

        expect(ok).toBe(true);
        expect(await repository.findActiveById(s.id, owner)).toBeNull();
        expect(await repository.findOpenByOwner(owner)).toEqual([]);
        expect((await auditOf(owner)).map((e) => e.action)).toEqual(["borrar"]);
      });

      it("anular una sesión ya anulada o ajena devuelve false y no audita", async () => {
        const { repository, newTaskId, auditOf } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);
        const anulada = { ...s, deletedAt: hora(5), updatedAt: hora(5) };
        const borrado = evento(owner, s, { action: "borrar", after: null });
        await repository.deleteAudited(anulada, borrado);

        expect(await repository.deleteAudited(anulada, borrado)).toBe(false);
        const ajena = { ...anulada, ownerId: randomUUID() };
        expect(await repository.deleteAudited(ajena, borrado)).toBe(false);
        expect(await auditOf(owner)).toHaveLength(1);
      });

      it("si falla la auditoría la sesión no se anula", async () => {
        const { repository, newTaskId, eventoQueFalla } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);

        await expect(
          repository.deleteAudited(
            { ...s, deletedAt: hora(5) },
            eventoQueFalla(evento(owner, s, { action: "borrar", after: null })),
          ),
        ).rejects.toThrow();

        expect(await repository.findActiveById(s.id, owner)).toEqual(s);
      });

      it("una sesión anulada libera su hueco de sesión abierta y de tarea", async () => {
        const { repository, newTaskId } = await nuevo();
        const owner = randomUUID();
        const s = sesion(owner, await newTaskId());
        await repository.startWithinLimit(s, 2);
        await repository.deleteAudited(
          { ...s, deletedAt: hora(5) },
          evento(owner, s, { action: "borrar", after: null }),
        );

        const result = await repository.startWithinLimit(sesion(owner, s.taskId), 2);

        expect(result.kind).toBe("started");
      });
    });

    it("varias iniciaciones simultáneas del mismo técnico nunca dejan más de 2 abiertas", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const tareas = await Promise.all(Array.from({ length: 8 }, () => newTaskId()));

      const resultados = await Promise.all(
        tareas.map((taskId) => repository.startWithinLimit(sesion(owner, taskId), 2)),
      );

      expect(resultados.filter((r) => r.kind === "started")).toHaveLength(2);
      expect(resultados.filter((r) => r.kind === "limit")).toHaveLength(6);
      expect(await repository.findOpenByOwner(owner)).toHaveLength(2);
    });

    it("varias iniciaciones simultáneas de la MISMA tarea dejan una sola sesión abierta", async () => {
      const { repository, newTaskId } = await nuevo();
      const owner = randomUUID();
      const taskId = await newTaskId();

      const resultados = await Promise.all(
        Array.from({ length: 5 }, () => repository.startWithinLimit(sesion(owner, taskId), 2)),
      );

      expect(resultados.filter((r) => r.kind === "started")).toHaveLength(1);
      expect(resultados.filter((r) => r.kind === "existing")).toHaveLength(4);
      expect(await repository.findOpenByOwner(owner)).toHaveLength(1);
    });

    // Cierre de mes (Parte 12, B2). Año lejano al azar: en PostgreSQL la base se comparte con otros ficheros y la
    // consulta no debe poder cerrar sesiones que no son de esta prueba.
    it("closeOpenStartedBetween cierra solo las abiertas, no anuladas, que empezaron en [from, before) y antes del fin", async () => {
      const { repository, newTaskId } = await nuevo();
      const year = 2500 + Math.floor(Math.random() * 400);
      const at = (mo: number, d: number, h = 0): Date => new Date(Date.UTC(year, mo - 1, d, h));
      const owner = randomUUID();
      const nueva = async (over: Partial<WorkSession>): Promise<WorkSession> => {
        const s = sesion(owner, await newTaskId(), over);
        await repository.startWithinLimit(s, 10);
        return s;
      };
      const dentro = await nueva({ startedAt: at(6, 10, 8) });
      const enElBorde = await nueva({ startedAt: at(6, 1, 0) });
      const despues = await nueva({ startedAt: at(7, 1, 0) });
      const antes = await nueva({ startedAt: at(5, 31, 23) });
      const yaCerrada = await nueva({ startedAt: at(6, 11, 8), endedAt: at(6, 11, 9) });

      const ids = await repository.closeOpenStartedBetween(
        at(6, 1, 0),
        at(7, 1, 0),
        at(6, 30, 22),
        at(7, 3, 9),
      );

      expect([...ids]).toEqual(expect.arrayContaining([dentro.id, enElBorde.id]));
      expect(ids).not.toContain(despues.id);
      expect(ids).not.toContain(antes.id);
      expect(ids).not.toContain(yaCerrada.id);
      expect((await repository.findActiveById(dentro.id, owner))?.endedAt).toEqual(at(6, 30, 22));
      expect((await repository.findActiveById(despues.id, owner))?.endedAt).toBeNull();
      expect((await repository.findActiveById(yaCerrada.id, owner))?.endedAt).toEqual(at(6, 11, 9));
      expect(await repository.findOpenByOwner(owner)).toEqual([antes, despues]);
    });
  });
}
