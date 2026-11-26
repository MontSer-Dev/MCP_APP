// Parte 11, T3 (S3.2, S3.3, S3.4, S5): entidades del catálogo y sus reglas puras. El dominio calcula la forma
// normalizada; el llamante nunca la fija. Datos sintéticos.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DomainError } from "../../../src/domain/errors.ts";
import {
  MAX_DEPARTMENT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_NUMBER_LENGTH,
  editedBlock,
  editedBudget,
  editedProject,
  newBlock,
  newBudget,
  newClient,
  newProject,
  newSubclient,
} from "../../../src/domain/catalog/entities.ts";
import {
  acceptsNewTasks,
  assertProjectMatchesBudgetClient,
  assertSubclientBelongsToClient,
} from "../../../src/domain/catalog/rules.ts";

const NOW = new Date("2026-12-02T08:30:00.000Z");
const invalid = (fn: () => unknown): void => {
  expect(fn).toThrow(expect.objectContaining({ code: "entrada_invalida" }));
};

describe("entidades: los nombres se guardan sin caracteres invisibles", () => {
  // Un nombre con un carácter invisible se ve igual que otro sin él: guardarlo tal cual permitiría dos
  // nombres «exactos» distintos que a la vista son el mismo (V3).
  it.each([
    ["ancho cero", "Ac​me"],
    ["relleno de hangul", "Acㅤme"],
    ["braille en blanco", "Ac⠀me"],
  ])("un cliente con un carácter invisible (%s) se guarda sin él", (_caso, nombre) => {
    const client = newClient(randomUUID(), nombre, NOW);

    expect(client.name).toBe("Acme");
    expect(client.normalizedName).toBe("acme");
  });
});

describe("entidades: el dominio calcula la forma normalizada", () => {
  it("un cliente guarda el nombre sin espacios sobrantes y su forma normalizada, activo", () => {
    const client = newClient(randomUUID(), "  Fábricas   Ñandú ", NOW);

    expect(client).toMatchObject({
      name: "Fábricas   Ñandú",
      normalizedName: "fabricas nandu",
      active: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it("subcliente, proyecto y bloque nacen activos; el proyecto, abierto y con cliente opcional", () => {
    const clientId = randomUUID();

    expect(newSubclient(randomUUID(), clientId, "Sede Ñ", NOW)).toMatchObject({
      clientId,
      normalizedName: "sede n",
      active: true,
    });
    expect(newProject(randomUUID(), "Línea 1", null, NOW)).toMatchObject({
      clientId: null,
      status: "abierto",
      normalizedName: "linea 1",
      active: true,
    });
    expect(newBlock(randomUUID(), "Soldadura Ñ", "Bloque Á", NOW)).toMatchObject({
      department: "Soldadura Ñ",
      normalizedDepartment: "soldadura n",
      normalizedName: "bloque a",
      active: true,
    });
  });

  it("un presupuesto exige cliente, guarda la forma normalizada del número y nace abierto", () => {
    const clientId = randomUUID();
    const budget = newBudget(randomUUID(), " PRE-0001 á ", clientId, null, NOW);

    expect(budget).toMatchObject({
      number: "PRE-0001 á",
      normalizedNumber: "pre-0001 a",
      clientId,
      projectId: null,
      status: "abierto",
      active: true,
    });
    invalid(() => newBudget(randomUUID(), "PRE-1", "", null, NOW));
  });

  it("rechaza nombres vacíos, solo de caracteres invisibles o demasiado largos", () => {
    invalid(() => newClient(randomUUID(), "   ", NOW));
    invalid(() => newClient(randomUUID(), "​‍﻿", NOW));
    invalid(() => newClient(randomUUID(), "a".repeat(MAX_NAME_LENGTH + 1), NOW));
    expect(newClient(randomUUID(), "a".repeat(MAX_NAME_LENGTH), NOW).active).toBe(true);
  });

  it("rechaza valores que no son texto (la capa MCP valida, el dominio no se fía)", () => {
    invalid(() => newClient(randomUUID(), 12 as unknown as string, NOW));
  });

  it("aplica los límites del número (40) y del departamento (80)", () => {
    invalid(() =>
      newBudget(randomUUID(), "n".repeat(MAX_NUMBER_LENGTH + 1), randomUUID(), null, NOW),
    );
    invalid(() => newBlock(randomUUID(), "d".repeat(MAX_DEPARTMENT_LENGTH + 1), "x", NOW));
    expect(
      newBlock(randomUUID(), "d".repeat(MAX_DEPARTMENT_LENGTH), "x", NOW).department,
    ).toHaveLength(80);
  });

  it("editar recalcula la forma normalizada y la fecha de cambio", () => {
    const later = new Date("2026-12-03T08:30:00.000Z");
    const project = newProject(randomUUID(), "Uno", null, NOW);

    const edited = editedProject(project, { name: "DOS Á", status: "cerrado" }, later);

    expect(edited).toMatchObject({
      name: "DOS Á",
      normalizedName: "dos a",
      status: "cerrado",
      updatedAt: later,
      createdAt: NOW,
    });
    expect(project.name).toBe("Uno");
  });

  it("editar rechaza un estado que no es abierto ni cerrado", () => {
    const project = newProject(randomUUID(), "Uno", null, NOW);

    invalid(() => editedProject(project, { status: "borrado" as unknown as "abierto" }, NOW));
  });

  it("editar un bloque y un presupuesto recalcula sus formas normalizadas", () => {
    const block = editedBlock(
      newBlock(randomUUID(), "Taller", "A", NOW),
      { department: "ÁREA" },
      NOW,
    );
    const budget = editedBudget(
      newBudget(randomUUID(), "P-1", randomUUID(), null, NOW),
      { number: "P-Ñ" },
      NOW,
    );

    expect(block.normalizedDepartment).toBe("area");
    expect(budget.normalizedNumber).toBe("p-n");
  });
});

describe("reglas: subcliente de su cliente (S3.2)", () => {
  const clientId = randomUUID();
  const subclient = newSubclient(randomUUID(), clientId, "Sede", NOW);

  it("acepta el subcliente de ese cliente", () => {
    expect(() => {
      assertSubclientBelongsToClient(clientId, subclient);
    }).not.toThrow();
  });

  it("rechaza el subcliente de otro cliente y el que no existe, con el mismo error", () => {
    for (const subject of [subclient, null]) {
      expect(() => {
        assertSubclientBelongsToClient(randomUUID(), subject);
      }).toThrow(expect.objectContaining({ code: "entrada_invalida" }));
    }
  });
});

describe("reglas: presupuesto y proyecto del mismo cliente (S3.3)", () => {
  const clientId = randomUUID();

  it("acepta un proyecto del mismo cliente", () => {
    const project = newProject(randomUUID(), "P", clientId, NOW);

    expect(() => {
      assertProjectMatchesBudgetClient(clientId, project);
    }).not.toThrow();
  });

  it("rechaza el proyecto de otro cliente, el que no tiene cliente y el que no existe", () => {
    const subjects = [
      newProject(randomUUID(), "P", randomUUID(), NOW),
      newProject(randomUUID(), "Q", null, NOW),
      null,
    ];
    for (const subject of subjects) {
      expect(() => {
        assertProjectMatchesBudgetClient(clientId, subject);
      }).toThrow(DomainError);
    }
  });
});

describe("reglas: proyecto cerrado sin tareas nuevas (S3.4)", () => {
  it("un proyecto abierto y activo admite tareas nuevas", () => {
    expect(acceptsNewTasks(newProject(randomUUID(), "P", null, NOW))).toBe(true);
  });

  it("uno cerrado o desactivado no las admite", () => {
    const project = newProject(randomUUID(), "P", null, NOW);

    expect(acceptsNewTasks({ ...project, status: "cerrado" })).toBe(false);
    expect(acceptsNewTasks({ ...project, active: false })).toBe(false);
  });

  it("cerrar un proyecto no cambia ni su identidad ni sus datos (las horas cuelgan de su id)", () => {
    const project = newProject(randomUUID(), "P", randomUUID(), NOW);

    const closed = editedProject(project, { status: "cerrado" }, NOW);

    expect(closed).toMatchObject({
      id: project.id,
      name: "P",
      clientId: project.clientId,
      active: true,
    });
  });
});
