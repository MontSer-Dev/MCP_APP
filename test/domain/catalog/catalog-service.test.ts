// Parte 11, T3 (S3.1, S3.2, S3.4, S3.5, S3.9, S3.10; S4): servicio de catálogos de clientes, subclientes,
// proyectos y bloques. Se usa la política real (`authorize`, importada solo desde la prueba: el dominio no
// importa src/security/) y un registro de auditoría falso. Datos sintéticos.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { AuditChangeLog, ChangeEvent } from "../../../src/domain/audit-changes.ts";
import { ROLES, type Role } from "../../../src/domain/authorization.ts";
import { MAX_NAME_LENGTH } from "../../../src/domain/catalog/entities.ts";
import { createCatalogService } from "../../../src/domain/catalog/catalog-service.ts";
import { DomainError } from "../../../src/domain/errors.ts";
import { InMemoryCatalogRepository } from "../../../src/persistence/in-memory-catalog-repository.ts";
import { authorize } from "../../../src/security/authorization.ts";

const AHORA = new Date("2026-12-02T08:30:00.000Z");

class FakeAuditLog implements AuditChangeLog {
  readonly events: ChangeEvent[] = [];
  failWith: Error | null = null;

  record(event: ChangeEvent): Promise<void> {
    if (this.failWith !== null) return Promise.reject(this.failWith);
    this.events.push(event);
    return Promise.resolve();
  }
}

function montar() {
  const auditLog = new FakeAuditLog();
  const repository = new InMemoryCatalogRepository(auditLog);
  const service = createCatalogService({ authorize, repository, now: () => AHORA });
  return { auditLog, repository, service };
}

const actorOf = (role: Role | null) => ({ id: randomUUID(), role });
const tecnico = actorOf("tecnico");

const rejectsWith = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ name: "DomainError", code });

describe("búsqueda de clientes (prueba 1)", () => {
  it("sin coincidencias devuelve «ninguna»", async () => {
    const { service } = montar();

    expect(await service.searchClients(tecnico, { query: "zzz" })).toEqual({ status: "ninguna" });
  });

  it("con una coincidencia la devuelve, sin distinguir mayúsculas ni acentos", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Fábricas Ñandú" });
    await service.createClient(tecnico, { name: "Otro cliente" });

    const result = await service.searchClients(tecnico, { query: "FABRICAS nandu" });

    expect(result.status).toBe("una");
    expect(result.status === "una" && result.client.name).toBe("Fábricas Ñandú");
  });

  it("con varias devuelve la lista para elegir, ordenada, por parte del nombre", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Acme Sur" });
    await service.createClient(tecnico, { name: "Acme Norte" });
    await service.createClient(tecnico, { name: "Otro" });

    const result = await service.searchClients(tecnico, { query: "ÁCME" });

    expect(result.status).toBe("varias");
    expect(result.status === "varias" && result.clients.map((c) => c.name)).toEqual([
      "Acme Norte",
      "Acme Sur",
    ]);
    expect(result.status === "varias" && result.truncated).toBe(false);
  });

  it("avisa de que la lista está recortada cuando hay más de 50", async () => {
    const { service } = montar();
    for (let n = 0; n < 51; n++)
      await service.createClient(tecnico, { name: `Masivo ${String(n)}` });

    const result = await service.searchClients(tecnico, { query: "masivo" });

    expect(result.status === "varias" && result.clients).toHaveLength(50);
    expect(result.status === "varias" && result.truncated).toBe(true);
  });

  it("rechaza una consulta vacía, de solo caracteres invisibles o demasiado larga", async () => {
    const { service } = montar();

    for (const query of ["  ", "​﻿", "a".repeat(MAX_NAME_LENGTH + 1)]) {
      await rejectsWith(service.searchClients(tecnico, { query }), "entrada_invalida");
    }
  });

  it("por defecto solo ofrece clientes activos; con la opción incluye los inactivos (D12)", async () => {
    const { service } = montar();
    const created = await service.createClient(tecnico, { name: "Cliente Antiguo" });
    if (created.status !== "guardado") throw new Error("no se creó");
    await service.deactivate(tecnico, "cliente", created.entity.id);

    expect(await service.searchClients(tecnico, { query: "antiguo" })).toEqual({
      status: "ninguna",
    });
    const all = await service.searchClients(tecnico, { query: "antiguo", includeInactive: true });
    expect(all.status === "una" && all.client.active).toBe(false);
  });
});

describe("autorización: catálogo para cualquier rol conocido (prueba 5)", () => {
  it.each(ROLES)("el rol %s puede crear y buscar clientes", async (role) => {
    const { service } = montar();
    const actor = actorOf(role);

    const created = await service.createClient(actor, { name: `Cliente de ${role}` });

    expect(created.status).toBe("guardado");
    expect((await service.searchClients(actor, { query: role })).status).toBe("una");
  });

  it("un rol nulo se deniega en todo, sin tocar datos ni auditoría", async () => {
    const { auditLog, service } = montar();
    const nobody = actorOf(null);
    const existing = await service.createClient(tecnico, { name: "Existente" });
    if (existing.status !== "guardado") throw new Error("no se creó");
    const id = existing.entity.id;
    const events = auditLog.events.length;

    const attempts = [
      service.searchClients(nobody, { query: "x" }),
      service.createClient(nobody, { name: "Nuevo" }),
      service.createSubclient(nobody, { clientId: id, name: "S" }),
      service.createProject(nobody, { name: "P" }),
      service.createBlock(nobody, { department: "D", name: "B" }),
      service.editClient(nobody, id, { name: "Otro" }),
      service.deactivate(nobody, "cliente", id),
      service.reactivate(nobody, "cliente", id),
      service.getEntity(nobody, "cliente", id),
      service.listProjects(nobody, {}),
      service.listBlocks(nobody, {}),
      service.listSubclients(nobody, id, {}),
      service.assertSubclientOfClient(nobody, id, id),
      service.assertProjectAcceptsNewTasks(nobody, id),
    ];

    for (const attempt of attempts) await rejectsWith(attempt, "no_autorizado");
    expect(auditLog.events).toHaveLength(events);
    expect((await service.searchClients(tecnico, { query: "nuevo" })).status).toBe("ninguna");
  });

  it("la denegación no revela nada: mismo mensaje con un recurso que existe y con uno que no", async () => {
    const { service } = montar();
    const created = await service.createClient(tecnico, { name: "Existente" });
    if (created.status !== "guardado") throw new Error("no se creó");

    const known = await service
      .deactivate(actorOf(null), "cliente", created.entity.id)
      .catch((e: unknown) => e);
    const unknown = await service
      .deactivate(actorOf(null), "cliente", randomUUID())
      .catch((e: unknown) => e);

    expect(known).toBeInstanceOf(DomainError);
    expect((known as DomainError).message).toBe((unknown as DomainError).message);
  });
});

describe("duplicados (prueba 10; D12)", () => {
  it("un nombre exacto ya existente se rechaza", async () => {
    const { auditLog, service } = montar();
    await service.createClient(tecnico, { name: "Acme Norte" });
    const events = auditLog.events.length;

    await rejectsWith(service.createClient(tecnico, { name: " Acme Norte " }), "entrada_invalida");
    await rejectsWith(
      service.createClient(tecnico, { name: "Acme Norte", confirmDuplicate: true }),
      "entrada_invalida",
    );

    expect(auditLog.events).toHaveLength(events);
  });

  it("un nombre parecido (sin mayúsculas ni acentos) avisa y NO crea nada", async () => {
    const { auditLog, service } = montar();
    const original = await service.createClient(tecnico, { name: "Ñandú Norte" });
    if (original.status !== "guardado") throw new Error("no se creó");
    const events = auditLog.events.length;

    const warning = await service.createClient(tecnico, { name: "NANDU  norte" });

    expect(warning.status).toBe("posible_duplicado");
    expect(warning.status === "posible_duplicado" && warning.similar.map((c) => c.id)).toEqual([
      original.entity.id,
    ]);
    expect(auditLog.events).toHaveLength(events);
    expect((await service.searchClients(tecnico, { query: "nandu norte" })).status).toBe("una");
  });

  // Los invisibles se quitan al guardar el nombre (V3): «Ac<ancho cero>me Nor<guion blando>te» pasa a ser
  // «Acme Norte», un duplicado EXACTO. Se rechaza, también con la confirmación de la interfaz: no hay forma de
  // crear dos clientes que a la vista se llamen igual.
  it("un nombre con caracteres invisibles se guarda sin ellos y es un duplicado exacto: se rechaza", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Acme Norte" });
    const conInvisibles = "Ac\u200Bme Nor\u00ADte";

    await rejectsWith(service.createClient(tecnico, { name: conInvisibles }), "entrada_invalida");
    await rejectsWith(
      service.createClient(tecnico, { name: conInvisibles, confirmDuplicate: true }),
      "entrada_invalida",
    );
    expect((await service.searchClients(tecnico, { query: "acme norte" })).status).toBe("una");
  });

  it("con la confirmación de la interfaz (confirmDuplicate: true) se crea y los dos conviven", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Acme Norte" });

    const created = await service.createClient(tecnico, {
      name: "ACME norte",
      confirmDuplicate: true,
    });

    expect(created.status).toBe("guardado");
    const found = await service.searchClients(tecnico, { query: "acme norte" });
    expect(found.status === "varias" && found.clients).toHaveLength(2);
  });

  it("solo el valor booleano true confirma: un texto o un número no", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Acme Norte" });

    for (const confirmDuplicate of ["true", 1, "si"]) {
      const result = await service.createClient(tecnico, {
        name: "ACME NORTE",
        confirmDuplicate: confirmDuplicate as unknown as boolean,
      });
      expect(result.status).toBe("posible_duplicado");
    }
  });

  it("un cliente desactivado también cuenta para el aviso", async () => {
    const { service } = montar();
    const old = await service.createClient(tecnico, { name: "Acme Norte" });
    if (old.status !== "guardado") throw new Error("no se creó");
    await service.deactivate(tecnico, "cliente", old.entity.id);

    const warning = await service.createClient(tecnico, { name: "acme norte" });

    expect(warning.status).toBe("posible_duplicado");
  });

  it("el mismo nombre de subcliente en otro cliente es válido; el parecido en el mismo cliente avisa", async () => {
    const { service } = montar();
    const a = await service.createClient(tecnico, { name: "Cliente A" });
    const b = await service.createClient(tecnico, { name: "Cliente B" });
    if (a.status !== "guardado" || b.status !== "guardado") throw new Error("no se creó");
    await service.createSubclient(tecnico, { clientId: a.entity.id, name: "Sede Ñ" });

    const other = await service.createSubclient(tecnico, { clientId: b.entity.id, name: "Sede Ñ" });
    const same = await service.createSubclient(tecnico, { clientId: a.entity.id, name: "SEDE N" });

    expect(other.status).toBe("guardado");
    expect(same.status).toBe("posible_duplicado");
  });

  it("renombrar a un nombre parecido avisa, y con confirmación se guarda; a uno exacto se rechaza", async () => {
    const { service } = montar();
    await service.createClient(tecnico, { name: "Acme Norte" });
    const other = await service.createClient(tecnico, { name: "Otro" });
    if (other.status !== "guardado") throw new Error("no se creó");

    const warning = await service.editClient(tecnico, other.entity.id, { name: "ACME NORTE" });
    const saved = await service.editClient(tecnico, other.entity.id, {
      name: "ACME NORTE",
      confirmDuplicate: true,
    });

    expect(warning.status).toBe("posible_duplicado");
    expect(saved.status === "guardado" && saved.entity.name).toBe("ACME NORTE");
    await rejectsWith(
      service.editClient(tecnico, other.entity.id, { name: "Acme Norte" }),
      "entrada_invalida",
    );
  });

  it("un bloque repite nombre en otro departamento, no en el mismo", async () => {
    const { service } = montar();
    await service.createBlock(tecnico, { department: "Taller", name: "Bloque 1" });

    const other = await service.createBlock(tecnico, { department: "Oficina", name: "Bloque 1" });

    expect(other.status).toBe("guardado");
    await rejectsWith(
      service.createBlock(tecnico, { department: "Taller", name: "Bloque 1" }),
      "entrada_invalida",
    );
  });
});

describe("subcliente solo con su cliente (prueba 2)", () => {
  it("acepta el subcliente de su cliente y rechaza el de otro o uno que no existe", async () => {
    const { service } = montar();
    const a = await service.createClient(tecnico, { name: "Cliente A" });
    const b = await service.createClient(tecnico, { name: "Cliente B" });
    if (a.status !== "guardado" || b.status !== "guardado") throw new Error("no se creó");
    const sub = await service.createSubclient(tecnico, { clientId: a.entity.id, name: "Sede" });
    if (sub.status !== "guardado") throw new Error("no se creó");

    await expect(
      service.assertSubclientOfClient(tecnico, a.entity.id, sub.entity.id),
    ).resolves.toBeUndefined();
    await rejectsWith(
      service.assertSubclientOfClient(tecnico, b.entity.id, sub.entity.id),
      "entrada_invalida",
    );
    await rejectsWith(
      service.assertSubclientOfClient(tecnico, a.entity.id, randomUUID()),
      "entrada_invalida",
    );
  });

  it("no se crea un subcliente de un cliente que no existe ni de uno desactivado", async () => {
    const { service } = montar();
    const client = await service.createClient(tecnico, { name: "Cliente A" });
    if (client.status !== "guardado") throw new Error("no se creó");
    await service.deactivate(tecnico, "cliente", client.entity.id);

    await rejectsWith(
      service.createSubclient(tecnico, { clientId: randomUUID(), name: "Sede" }),
      "no_encontrada",
    );
    await rejectsWith(
      service.createSubclient(tecnico, { clientId: client.entity.id, name: "Sede" }),
      "entrada_invalida",
    );
  });

  it("lista los subclientes de un cliente, y los inactivos solo si se piden", async () => {
    const { service } = montar();
    const client = await service.createClient(tecnico, { name: "Cliente A" });
    if (client.status !== "guardado") throw new Error("no se creó");
    const keep = await service.createSubclient(tecnico, {
      clientId: client.entity.id,
      name: "Sede 1",
    });
    const off = await service.createSubclient(tecnico, {
      clientId: client.entity.id,
      name: "Sede 2",
    });
    if (keep.status !== "guardado" || off.status !== "guardado") throw new Error("no se creó");
    await service.deactivate(tecnico, "subcliente", off.entity.id);

    const active = await service.listSubclients(tecnico, client.entity.id, {});
    const all = await service.listSubclients(tecnico, client.entity.id, { includeInactive: true });

    expect(active.map((s) => s.name)).toEqual(["Sede 1"]);
    expect(all.map((s) => s.name)).toEqual(["Sede 1", "Sede 2"]);
  });
});

describe("proyecto cerrado sin tareas nuevas, conservando sus datos (prueba 4)", () => {
  it("un proyecto abierto admite tareas; cerrado, no; y al reabrirlo vuelve a admitirlas", async () => {
    const { service } = montar();
    const created = await service.createProject(tecnico, { name: "Línea 1" });
    if (created.status !== "guardado") throw new Error("no se creó");
    const id = created.entity.id;

    await expect(service.assertProjectAcceptsNewTasks(tecnico, id)).resolves.toBeUndefined();
    await service.editProject(tecnico, id, { status: "cerrado" });
    await rejectsWith(service.assertProjectAcceptsNewTasks(tecnico, id), "entrada_invalida");
    await service.editProject(tecnico, id, { status: "abierto" });
    await expect(service.assertProjectAcceptsNewTasks(tecnico, id)).resolves.toBeUndefined();
  });

  it("cerrar no borra nada: el proyecto sigue con su mismo id y datos, para que sus horas lo sigan encontrando", async () => {
    const { service } = montar();
    const client = await service.createClient(tecnico, { name: "Cliente A" });
    if (client.status !== "guardado") throw new Error("no se creó");
    const created = await service.createProject(tecnico, {
      name: "Línea 1",
      clientId: client.entity.id,
    });
    if (created.status !== "guardado") throw new Error("no se creó");

    await service.editProject(tecnico, created.entity.id, { status: "cerrado" });

    expect(await service.getEntity(tecnico, "proyecto", created.entity.id)).toMatchObject({
      id: created.entity.id,
      name: "Línea 1",
      clientId: client.entity.id,
      status: "cerrado",
      active: true,
    });
  });

  it("un proyecto desactivado, o que no existe, tampoco admite tareas nuevas", async () => {
    const { service } = montar();
    const created = await service.createProject(tecnico, { name: "Línea 1" });
    if (created.status !== "guardado") throw new Error("no se creó");
    await service.deactivate(tecnico, "proyecto", created.entity.id);

    await rejectsWith(
      service.assertProjectAcceptsNewTasks(tecnico, created.entity.id),
      "entrada_invalida",
    );
    await rejectsWith(
      service.assertProjectAcceptsNewTasks(tecnico, randomUUID()),
      "entrada_invalida",
    );
  });

  it("el cliente del proyecto es opcional, pero si se indica debe existir", async () => {
    const { service } = montar();

    const withoutClient = await service.createProject(tecnico, { name: "Sin cliente" });

    expect(withoutClient.status === "guardado" && withoutClient.entity.clientId).toBeNull();
    await rejectsWith(
      service.createProject(tecnico, { name: "Con cliente falso", clientId: randomUUID() }),
      "no_encontrada",
    );
  });
});

describe("desactivar en lugar de borrar (prueba 9; D12)", () => {
  it("los catálogos no ofrecen ningún borrado", () => {
    const { service } = montar();

    expect(
      Object.keys(service).filter((name) => /delete|remove|borrar|eliminar/i.test(name)),
    ).toEqual([]);
  });

  it("desactivar deja de ofrecerlo, pero se sigue leyendo por id para los informes antiguos; reactivar lo devuelve", async () => {
    const { service } = montar();
    const client = await service.createClient(tecnico, { name: "Cliente A" });
    if (client.status !== "guardado") throw new Error("no se creó");
    const project = await service.createProject(tecnico, {
      name: "Línea 1",
      clientId: client.entity.id,
    });
    const block = await service.createBlock(tecnico, { department: "Taller", name: "Bloque 1" });
    if (project.status !== "guardado" || block.status !== "guardado") throw new Error("no se creó");

    await service.deactivate(tecnico, "cliente", client.entity.id);
    await service.deactivate(tecnico, "proyecto", project.entity.id);
    await service.deactivate(tecnico, "bloque", block.entity.id);

    expect((await service.searchClients(tecnico, { query: "cliente" })).status).toBe("ninguna");
    expect(await service.listProjects(tecnico, {})).toEqual([]);
    expect(await service.listBlocks(tecnico, {})).toEqual([]);
    expect(await service.getEntity(tecnico, "cliente", client.entity.id)).toMatchObject({
      active: false,
    });
    expect(await service.listProjects(tecnico, { includeInactive: true })).toHaveLength(1);
    expect(await service.listBlocks(tecnico, { includeInactive: true })).toHaveLength(1);

    await service.reactivate(tecnico, "cliente", client.entity.id);
    expect((await service.searchClients(tecnico, { query: "cliente" })).status).toBe("una");
  });

  it("desactivar y reactivar se auditan con el valor anterior y el nuevo; repetirlo no duplica la entrada", async () => {
    const { auditLog, service } = montar();
    const actor = actorOf("tecnico");
    const created = await service.createClient(actor, { name: "Cliente A" });
    if (created.status !== "guardado") throw new Error("no se creó");
    const id = created.entity.id;

    await service.deactivate(actor, "cliente", id);
    await service.deactivate(actor, "cliente", id);
    await service.reactivate(actor, "cliente", id);

    expect(auditLog.events.slice(1)).toEqual([
      expect.objectContaining({
        action: "desactivar",
        before: { active: true },
        after: { active: false },
      }),
      expect.objectContaining({
        action: "reactivar",
        before: { active: false },
        after: { active: true },
      }),
    ]);
  });

  it("un identificador que no existe responde «no encontrada»", async () => {
    const { service } = montar();

    await rejectsWith(service.deactivate(tecnico, "cliente", randomUUID()), "no_encontrada");
    await rejectsWith(service.getEntity(tecnico, "bloque", randomUUID()), "no_encontrada");
  });
});

describe("auditoría de los cambios en catálogos (S4)", () => {
  it("crear deja un evento del actor con el recurso y los campos nuevos, sin valor anterior", async () => {
    const { auditLog, service } = montar();
    const actor = actorOf("administracion");

    const created = await service.createClient(actor, { name: "Cliente A" });

    expect(created.status === "guardado" && auditLog.events).toEqual([
      {
        occurredAt: AHORA,
        actor: actor.id,
        action: "crear",
        resourceType: "cliente",
        resource: created.status === "guardado" ? created.entity.id : "",
        before: null,
        after: { name: "Cliente A", active: true },
        reason: null,
        correlation: null,
      },
    ]);
  });

  it("editar guarda solo los campos que cambian; si no cambia nada, no guarda ni audita", async () => {
    const { auditLog, service } = montar();
    const created = await service.createProject(tecnico, { name: "Línea 1" });
    if (created.status !== "guardado") throw new Error("no se creó");
    const events = auditLog.events.length;

    await service.editProject(tecnico, created.entity.id, { status: "cerrado" });
    await service.editProject(tecnico, created.entity.id, { status: "cerrado", name: "Línea 1" });

    expect(auditLog.events).toHaveLength(events + 1);
    expect(auditLog.events.at(-1)).toMatchObject({
      action: "editar",
      resourceType: "proyecto",
      before: { status: "abierto" },
      after: { status: "cerrado" },
    });
  });

  it("si la auditoría falla al crear, no queda el cliente y el error se propaga", async () => {
    const { auditLog, service } = montar();
    auditLog.failWith = new Error("auditoría caída");

    await expect(service.createClient(tecnico, { name: "Cliente A" })).rejects.toThrow(
      "auditoría caída",
    );

    auditLog.failWith = null;
    expect((await service.searchClients(tecnico, { query: "cliente" })).status).toBe("ninguna");
  });

  it("si la auditoría falla al editar o al desactivar, el valor anterior se conserva", async () => {
    const { auditLog, service } = montar();
    const created = await service.createClient(tecnico, { name: "Cliente A" });
    if (created.status !== "guardado") throw new Error("no se creó");
    auditLog.failWith = new Error("auditoría caída");

    await expect(
      service.editClient(tecnico, created.entity.id, { name: "Cliente B" }),
    ).rejects.toThrow();
    await expect(service.deactivate(tecnico, "cliente", created.entity.id)).rejects.toThrow();

    expect(await service.getEntity(tecnico, "cliente", created.entity.id)).toMatchObject({
      name: "Cliente A",
      active: true,
    });
  });
});

describe("validación de la entrada", () => {
  it("los nombres vacíos o demasiado largos se rechazan al crear y al editar", async () => {
    const { service } = montar();
    const created = await service.createClient(tecnico, { name: "Cliente A" });
    if (created.status !== "guardado") throw new Error("no se creó");

    await rejectsWith(service.createClient(tecnico, { name: "" }), "entrada_invalida");
    await rejectsWith(
      service.createBlock(tecnico, { department: "d".repeat(81), name: "B" }),
      "entrada_invalida",
    );
    await rejectsWith(
      service.editClient(tecnico, created.entity.id, { name: "a".repeat(MAX_NAME_LENGTH + 1) }),
      "entrada_invalida",
    );
  });

  it("mover un proyecto a otro cliente exige que ese cliente exista", async () => {
    const { service } = montar();
    const created = await service.createProject(tecnico, { name: "Línea 1" });
    if (created.status !== "guardado") throw new Error("no se creó");

    await rejectsWith(
      service.editProject(tecnico, created.entity.id, { clientId: randomUUID() }),
      "no_encontrada",
    );
  });
});
