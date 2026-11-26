// Contrato común del repositorio de catálogos (Parte 11, T3; S3, S4, S9). Lo cumplen la versión en memoria y,
// más adelante, la de PostgreSQL, que comparte base entre pruebas: por eso todo nombre y número lleva una marca
// aleatoria propia, los identificadores son `randomUUID` y ninguna prueba supone tablas vacías. Datos sintéticos.
import { randomInt, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  ChangeAction,
  ChangeEvent,
  ChangeResourceType,
} from "../../src/domain/audit-changes.ts";
import type { CatalogRepository } from "../../src/domain/catalog/catalog-repository.ts";
import {
  editedBlock,
  editedBudget,
  editedClient,
  editedProject,
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../src/domain/catalog/entities.ts";
import { normalizeName } from "../../src/domain/normalize.ts";

export interface CatalogFixture {
  readonly repository: CatalogRepository;
  // Identificador interno de un usuario que existe para el adaptador (en PostgreSQL, con fila en app.users).
  readonly userId: string;
  // Entradas de auditoría del actor, en orden de inserción.
  readonly auditOf: (actor: string) => Promise<readonly ChangeEvent[]>;
  // Evento que la auditoría rechaza (en PostgreSQL, un `resource` de más de 64 caracteres viola un CHECK).
  readonly eventoQueFalla: (base: ChangeEvent) => ChangeEvent;
}

const NOW = new Date("2026-12-02T08:30:00.000Z");
const LATER = new Date("2026-12-03T08:30:00.000Z");

// Marca aleatoria solo de letras, para que dos pruebas nunca compartan nombre y para no parecer datos reales.
function mark(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  return Array.from({ length: 10 }, () => letters[randomInt(0, letters.length)]).join("");
}

function eventOf(
  userId: string,
  action: ChangeAction,
  resourceType: ChangeResourceType,
  resource: string,
): ChangeEvent {
  return {
    occurredAt: NOW,
    actor: userId,
    action,
    resourceType,
    resource,
    before: action === "crear" ? null : { name: "antes" },
    after: action === "borrar" ? null : { name: "despues" },
    reason: null,
    correlation: null,
  };
}

export function catalogRepositoryContract(nuevo: () => Promise<CatalogFixture>) {
  describe("contrato del repositorio de catálogos: altas y lecturas", () => {
    it("guarda y devuelve un cliente, un subcliente, un proyecto y un bloque, cada uno con su entrada de auditoría", async () => {
      const { repository, userId, auditOf } = await nuevo();
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      const subclient = newSubclient(randomUUID(), client.id, `Sede ${mark()}`, NOW);
      const project = newProject(randomUUID(), `Proyecto ${mark()}`, client.id, NOW);
      const block = newBlock(randomUUID(), `Depto ${mark()}`, `Bloque ${mark()}`, NOW);

      expect(
        await repository.insertAudited(
          "cliente",
          client,
          eventOf(userId, "crear", "cliente", client.id),
        ),
      ).toBe("ok");
      await repository.insertAudited(
        "subcliente",
        subclient,
        eventOf(userId, "crear", "subcliente", subclient.id),
      );
      await repository.insertAudited(
        "proyecto",
        project,
        eventOf(userId, "crear", "proyecto", project.id),
      );
      await repository.insertAudited("bloque", block, eventOf(userId, "crear", "bloque", block.id));

      expect(await repository.find("cliente", client.id)).toEqual(client);
      expect(await repository.find("subcliente", subclient.id)).toEqual(subclient);
      expect(await repository.find("proyecto", project.id)).toEqual(project);
      expect(await repository.find("bloque", block.id)).toEqual(block);
      expect((await auditOf(userId)).map((e) => e.resourceType)).toEqual([
        "cliente",
        "subcliente",
        "proyecto",
        "bloque",
      ]);
    });

    it("find devuelve null con un identificador que no existe", async () => {
      const { repository } = await nuevo();

      expect(await repository.find("cliente", randomUUID())).toBeNull();
      expect(await repository.findBudget(randomUUID())).toBeNull();
    });

    it("rechaza un nombre exacto repetido sin dejar rastro ni auditoría", async () => {
      const { repository, userId, auditOf } = await nuevo();
      const name = `Cliente ${mark()}`;
      const first = newClient(randomUUID(), name, NOW);
      const second = newClient(randomUUID(), name, NOW);
      await repository.insertAudited(
        "cliente",
        first,
        eventOf(userId, "crear", "cliente", first.id),
      );

      const result = await repository.insertAudited(
        "cliente",
        second,
        eventOf(userId, "crear", "cliente", second.id),
      );

      expect(result).toBe("duplicado");
      expect(await repository.find("cliente", second.id)).toBeNull();
      expect(await auditOf(userId)).toHaveLength(1);
    });

    it("acepta el mismo nombre de subcliente en otro cliente y el mismo nombre de bloque en otro departamento", async () => {
      const { repository, userId } = await nuevo();
      const a = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      const b = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      for (const c of [a, b]) {
        await repository.insertAudited("cliente", c, eventOf(userId, "crear", "cliente", c.id));
      }
      const name = `Sede ${mark()}`;
      const subA = newSubclient(randomUUID(), a.id, name, NOW);
      const subB = newSubclient(randomUUID(), b.id, name, NOW);
      const subRepeated = newSubclient(randomUUID(), a.id, name, NOW);
      const blockName = `Bloque ${mark()}`;
      const block1 = newBlock(randomUUID(), `Depto ${mark()}`, blockName, NOW);
      const block2 = newBlock(randomUUID(), `Depto ${mark()}`, blockName, NOW);

      const results = [
        await repository.insertAudited(
          "subcliente",
          subA,
          eventOf(userId, "crear", "subcliente", subA.id),
        ),
        await repository.insertAudited(
          "subcliente",
          subB,
          eventOf(userId, "crear", "subcliente", subB.id),
        ),
        await repository.insertAudited(
          "subcliente",
          subRepeated,
          eventOf(userId, "crear", "subcliente", subRepeated.id),
        ),
        await repository.insertAudited(
          "bloque",
          block1,
          eventOf(userId, "crear", "bloque", block1.id),
        ),
        await repository.insertAudited(
          "bloque",
          block2,
          eventOf(userId, "crear", "bloque", block2.id),
        ),
      ];

      expect(results).toEqual(["ok", "ok", "duplicado", "ok", "ok"]);
    });

    it("findSimilar devuelve los de la misma forma normalizada, activos o no, y no al propio candidato", async () => {
      const { repository, userId } = await nuevo();
      const token = mark();
      const original = newClient(randomUUID(), `Ñandú ${token}`, NOW);
      const inactive = { ...newClient(randomUUID(), `ÑANDÚ  ${token}`, NOW), active: false };
      const unrelated = newClient(randomUUID(), `Otro ${token}`, NOW);
      for (const c of [original, inactive, unrelated]) {
        await repository.insertAudited("cliente", c, eventOf(userId, "crear", "cliente", c.id));
      }
      const candidate = newClient(randomUUID(), `nandu ${token}`, NOW);

      const similar = await repository.findSimilar("cliente", candidate);
      const similarToOriginal = await repository.findSimilar("cliente", original);

      expect(similar.map((c) => c.id).sort()).toEqual([original.id, inactive.id].sort());
      expect(similarToOriginal.map((c) => c.id)).toEqual([inactive.id]);
    });

    it("searchClients busca por parte de la forma normalizada, oculta los inactivos y respeta el límite", async () => {
      const { repository, userId } = await nuevo();
      const token = mark();
      const names = [`Alfa Ñ ${token}`, `Beta Ñ ${token}`, `Gamma Ñ ${token}`];
      const [alfa, beta, gamma] = names.map((n) => newClient(randomUUID(), n, NOW));
      const inactive = { ...newClient(randomUUID(), `Delta Ñ ${token}`, NOW), active: false };
      for (const c of [alfa, beta, gamma, inactive]) {
        if (c === undefined) throw new Error("cliente de prueba no creado");
        await repository.insertAudited("cliente", c, eventOf(userId, "crear", "cliente", c.id));
      }
      const fragment = normalizeName(`Ñ ${token}`);

      const active = await repository.searchClients(fragment, {
        includeInactive: false,
        limit: 50,
      });
      const all = await repository.searchClients(fragment, { includeInactive: true, limit: 50 });
      const limited = await repository.searchClients(fragment, { includeInactive: true, limit: 2 });

      expect(active.map((c) => c.name)).toEqual(names);
      expect(all).toHaveLength(4);
      expect(limited.map((c) => c.name)).toEqual([names[0], names[1]]);
    });

    it("searchClients trata % y _ como texto, no como comodines", async () => {
      const { repository, userId } = await nuevo();
      const token = mark();
      const client = newClient(randomUUID(), `Aaa ${token}`, NOW);
      await repository.insertAudited(
        "cliente",
        client,
        eventOf(userId, "crear", "cliente", client.id),
      );
      const options = { includeInactive: true, limit: 50 };

      expect(await repository.searchClients(`a_a ${token}`, options)).toEqual([]);
      expect(await repository.searchClients(`a%${token}`, options)).toEqual([]);
      expect(await repository.searchClients(`aaa ${token}`, options)).toHaveLength(1);
    });

    it("list devuelve subclientes y proyectos de un cliente, y los inactivos solo si se piden", async () => {
      const { repository, userId } = await nuevo();
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      await repository.insertAudited(
        "cliente",
        client,
        eventOf(userId, "crear", "cliente", client.id),
      );
      const open = newSubclient(randomUUID(), client.id, `Sede ${mark()}`, NOW);
      const off = {
        ...newSubclient(randomUUID(), client.id, `Sede ${mark()}`, NOW),
        active: false,
      };
      const project = newProject(randomUUID(), `Proyecto ${mark()}`, client.id, NOW);
      for (const s of [open, off]) {
        await repository.insertAudited(
          "subcliente",
          s,
          eventOf(userId, "crear", "subcliente", s.id),
        );
      }
      await repository.insertAudited(
        "proyecto",
        project,
        eventOf(userId, "crear", "proyecto", project.id),
      );

      const active = await repository.list("subcliente", {
        includeInactive: false,
        clientId: client.id,
      });
      const all = await repository.list("subcliente", {
        includeInactive: true,
        clientId: client.id,
      });
      const projects = await repository.list("proyecto", {
        includeInactive: false,
        clientId: client.id,
      });

      expect(active.map((s) => s.id)).toEqual([open.id]);
      expect(all.map((s) => s.id).sort()).toEqual([open.id, off.id].sort());
      expect(projects.map((p) => p.id)).toEqual([project.id]);
    });
  });

  describe("contrato del repositorio de catálogos: cambios", () => {
    it("actualiza una entidad y deja una entrada de auditoría", async () => {
      const { repository, userId, auditOf } = await nuevo();
      const project = newProject(randomUUID(), `Proyecto ${mark()}`, null, NOW);
      await repository.insertAudited(
        "proyecto",
        project,
        eventOf(userId, "crear", "proyecto", project.id),
      );
      const closed = editedProject(project, { status: "cerrado" }, LATER);

      const result = await repository.updateAudited(
        "proyecto",
        closed,
        eventOf(userId, "editar", "proyecto", project.id),
      );

      expect(result).toBe("ok");
      expect(await repository.find("proyecto", project.id)).toEqual(closed);
      expect((await auditOf(userId)).map((e) => e.action)).toEqual(["crear", "editar"]);
    });

    it("no_encontrado si no existe, y duplicado si el nuevo nombre ya es de otra entidad, sin cambiar nada", async () => {
      const { repository, userId, auditOf } = await nuevo();
      const a = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      const b = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      for (const c of [a, b]) {
        await repository.insertAudited("cliente", c, eventOf(userId, "crear", "cliente", c.id));
      }

      const missing = await repository.updateAudited(
        "cliente",
        newClient(randomUUID(), "Fantasma", NOW),
        eventOf(userId, "editar", "cliente", a.id),
      );
      const clash = await repository.updateAudited(
        "cliente",
        editedClient(b, { name: a.name }, LATER),
        eventOf(userId, "editar", "cliente", b.id),
      );

      expect(missing).toBe("no_encontrado");
      expect(clash).toBe("duplicado");
      expect(await repository.find("cliente", b.id)).toEqual(b);
      expect(await auditOf(userId)).toHaveLength(2);
    });

    it("una entidad puede conservar su propio nombre al actualizarse (no choca consigo misma)", async () => {
      const { repository, userId } = await nuevo();
      const block = newBlock(randomUUID(), `Depto ${mark()}`, `Bloque ${mark()}`, NOW);
      await repository.insertAudited("bloque", block, eventOf(userId, "crear", "bloque", block.id));
      const off = { ...editedBlock(block, {}, LATER), active: false };

      expect(
        await repository.updateAudited(
          "bloque",
          off,
          eventOf(userId, "desactivar", "bloque", block.id),
        ),
      ).toBe("ok");
      expect((await repository.find("bloque", block.id))?.active).toBe(false);
    });
  });

  describe("contrato del repositorio de presupuestos", () => {
    async function withClient(fixture: CatalogFixture) {
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      await fixture.repository.insertAudited(
        "cliente",
        client,
        eventOf(fixture.userId, "crear", "cliente", client.id),
      );
      return client;
    }

    it("guarda y devuelve un presupuesto con su auditoría", async () => {
      const fixture = await nuevo();
      const client = await withClient(fixture);
      const budget = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);

      const result = await fixture.repository.insertBudgetAudited(
        budget,
        eventOf(fixture.userId, "crear", "presupuesto", budget.id),
      );

      expect(result).toBe("ok");
      expect(await fixture.repository.findBudget(budget.id)).toEqual(budget);
      expect((await fixture.auditOf(fixture.userId)).at(-1)?.resourceType).toBe("presupuesto");
    });

    it("el número es único por su forma normalizada (mayúsculas y acentos no cuentan)", async () => {
      const fixture = await nuevo();
      const client = await withClient(fixture);
      const token = mark();
      const first = newBudget(randomUUID(), `Pré-${token}`, client.id, null, NOW);
      const second = newBudget(randomUUID(), `PRE-${token.toUpperCase()}`, client.id, null, NOW);
      await fixture.repository.insertBudgetAudited(
        first,
        eventOf(fixture.userId, "crear", "presupuesto", first.id),
      );
      const before = (await fixture.auditOf(fixture.userId)).length;

      const result = await fixture.repository.insertBudgetAudited(
        second,
        eventOf(fixture.userId, "crear", "presupuesto", second.id),
      );

      expect(result).toBe("duplicado");
      expect(await fixture.repository.findBudget(second.id)).toBeNull();
      expect(await fixture.auditOf(fixture.userId)).toHaveLength(before);
    });

    it("lista por cliente o por proyecto, ocultando los inactivos salvo que se pidan", async () => {
      const fixture = await nuevo();
      const client = await withClient(fixture);
      const project = newProject(randomUUID(), `Proyecto ${mark()}`, client.id, NOW);
      await fixture.repository.insertAudited(
        "proyecto",
        project,
        eventOf(fixture.userId, "crear", "proyecto", project.id),
      );
      const linked = newBudget(randomUUID(), `PRE-${mark()}`, client.id, project.id, NOW);
      const loose = {
        ...newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW),
        active: false,
      };
      for (const b of [linked, loose]) {
        await fixture.repository.insertBudgetAudited(
          b,
          eventOf(fixture.userId, "crear", "presupuesto", b.id),
        );
      }

      const byClient = await fixture.repository.listBudgets({
        includeInactive: false,
        clientId: client.id,
      });
      const byClientAll = await fixture.repository.listBudgets({
        includeInactive: true,
        clientId: client.id,
      });
      const byProject = await fixture.repository.listBudgets({
        includeInactive: true,
        projectId: project.id,
      });

      expect(byClient.map((b) => b.id)).toEqual([linked.id]);
      expect(byClientAll.map((b) => b.id).sort()).toEqual([linked.id, loose.id].sort());
      expect(byProject.map((b) => b.id)).toEqual([linked.id]);
    });

    it("actualiza (duplicado y no_encontrado sin efecto) y borra con su auditoría", async () => {
      const fixture = await nuevo();
      const { repository, userId, auditOf } = fixture;
      const client = await withClient(fixture);
      const a = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
      const b = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
      for (const x of [a, b]) {
        await repository.insertBudgetAudited(x, eventOf(userId, "crear", "presupuesto", x.id));
      }

      const closed = editedBudget(a, { status: "cerrado" }, LATER);
      expect(
        await repository.updateBudgetAudited(
          closed,
          eventOf(userId, "editar", "presupuesto", a.id),
        ),
      ).toBe("ok");
      expect(
        await repository.updateBudgetAudited(
          editedBudget(b, { number: a.number }, LATER),
          eventOf(userId, "editar", "presupuesto", b.id),
        ),
      ).toBe("duplicado");
      expect(
        await repository.updateBudgetAudited(
          editedBudget(newBudget(randomUUID(), "X", client.id, null, NOW), {}, LATER),
          eventOf(userId, "editar", "presupuesto", a.id),
        ),
      ).toBe("no_encontrado");
      const entries = (await auditOf(userId)).length;

      expect(
        await repository.deleteBudgetAudited(b.id, eventOf(userId, "borrar", "presupuesto", b.id)),
      ).toBe("ok");
      expect(
        await repository.deleteBudgetAudited(b.id, eventOf(userId, "borrar", "presupuesto", b.id)),
      ).toBe("no_encontrado");

      expect(await repository.findBudget(a.id)).toEqual(closed);
      expect(await repository.findBudget(b.id)).toBeNull();
      expect(await auditOf(userId)).toHaveLength(entries + 1);
    });
  });

  describe("contrato: cada cambio y su auditoría son una sola operación (S9)", () => {
    it("si la auditoría falla al crear, no queda nada y el error se propaga", async () => {
      const { repository, userId, auditOf, eventoQueFalla } = await nuevo();
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);

      await expect(
        repository.insertAudited(
          "cliente",
          client,
          eventoQueFalla(eventOf(userId, "crear", "cliente", client.id)),
        ),
      ).rejects.toThrow();

      expect(await repository.find("cliente", client.id)).toBeNull();
      expect(await auditOf(userId)).toEqual([]);
    });

    it("si la auditoría falla al editar, la entidad conserva su valor anterior", async () => {
      const { repository, userId, auditOf, eventoQueFalla } = await nuevo();
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      const created = eventOf(userId, "crear", "cliente", client.id);
      await repository.insertAudited("cliente", client, created);

      await expect(
        repository.updateAudited(
          "cliente",
          editedClient(client, { name: `Otro ${mark()}` }, LATER),
          eventoQueFalla(eventOf(userId, "editar", "cliente", client.id)),
        ),
      ).rejects.toThrow();

      expect(await repository.find("cliente", client.id)).toEqual(client);
      expect(await auditOf(userId)).toEqual([created]);
    });

    it("si la auditoría falla al crear o al editar un presupuesto, o al borrarlo, no cambia nada", async () => {
      const { repository, userId, auditOf, eventoQueFalla } = await nuevo();
      const client = newClient(randomUUID(), `Cliente ${mark()}`, NOW);
      await repository.insertAudited(
        "cliente",
        client,
        eventOf(userId, "crear", "cliente", client.id),
      );
      const lost = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
      const kept = newBudget(randomUUID(), `PRE-${mark()}`, client.id, null, NOW);
      await repository.insertBudgetAudited(kept, eventOf(userId, "crear", "presupuesto", kept.id));
      const entries = (await auditOf(userId)).length;

      await expect(
        repository.insertBudgetAudited(
          lost,
          eventoQueFalla(eventOf(userId, "crear", "presupuesto", lost.id)),
        ),
      ).rejects.toThrow();
      await expect(
        repository.updateBudgetAudited(
          editedBudget(kept, { status: "cerrado" }, LATER),
          eventoQueFalla(eventOf(userId, "editar", "presupuesto", kept.id)),
        ),
      ).rejects.toThrow();
      await expect(
        repository.deleteBudgetAudited(
          kept.id,
          eventoQueFalla(eventOf(userId, "borrar", "presupuesto", kept.id)),
        ),
      ).rejects.toThrow();

      expect(await repository.findBudget(lost.id)).toBeNull();
      expect(await repository.findBudget(kept.id)).toEqual(kept);
      expect(await auditOf(userId)).toHaveLength(entries);
    });
  });
}
