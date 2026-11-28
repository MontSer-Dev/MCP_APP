// Comando de administración de equipos (cierre de la Parte 13; D15): «asignar» y «cerrar» asociaciones entre un
// responsable y sus técnicos, FUERA del chat y sin herramienta MCP. Recibe los identificadores (`sub`) de Keycloak,
// los traduce al identificador interno y usa las reglas de equipos que ya existen. Datos sintéticos y repositorios
// en memoria. Nunca imprime identificadores ni subject: solo alias y fechas.
import { describe, expect, it } from "vitest";
import { EXIT_CODES, runTeamsCli, SYSTEM_USER_ID } from "../../src/admin/teams-cli.ts";
import { InMemoryIdentityResolver } from "../../src/persistence/in-memory-identity-resolver.ts";
import { InMemoryTeamRepository } from "../../src/persistence/in-memory-team-repository.ts";
import { InMemoryUserRegistry } from "../../src/persistence/in-memory-user-registry.ts";

const ISSUER = "https://localhost/auth/realms/mcp-app";
const MONTSE = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const PEPE = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const LUIS = "33333333-cccc-4ccc-8ccc-ccccccccccc3";

function escenario() {
  const salida: string[] = [];
  const errores: string[] = [];
  const identity = new InMemoryIdentityResolver();
  const teams = new InMemoryTeamRepository();
  const registry = new InMemoryUserRegistry();
  let n = 0;
  const run = (...argv: string[]) =>
    runTeamsCli(argv, {
      identity,
      issuer: ISSUER,
      registry,
      teams,
      today: () => "2026-11-27",
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
      out: (t) => salida.push(t),
      err: (t) => errores.push(t),
    });
  const idDe = (sub: string) => identity.resolve({ issuer: ISSUER, subject: sub });
  return { run, salida, errores, teams, idDe };
}

const ASIGNAR_PEPE = [
  "asignar",
  "--responsable",
  MONTSE,
  "--tecnico",
  PEPE,
  "--desde",
  "2026-11-01",
];

describe("equipos asignar", () => {
  it("asocia a los técnicos con su responsable desde la fecha y muestra solo sus alias", async () => {
    const { run, salida, teams, idDe } = escenario();

    const codigo = await run(
      "asignar",
      "--responsable",
      MONTSE,
      "--tecnico",
      PEPE,
      "--tecnico",
      LUIS,
      "--desde",
      "2026-11-01",
    );

    expect(codigo).toBe(EXIT_CODES.ok);
    const lista = await teams.listByManager(await idDe(MONTSE));
    expect(lista.map((a) => [a.technicianId, a.validFrom, a.validTo])).toEqual([
      [await idDe(PEPE), "2026-11-01", null],
      [await idDe(LUIS), "2026-11-01", null],
    ]);
    expect(lista.every((a) => a.createdBy === SYSTEM_USER_ID)).toBe(true);
    const texto = salida.join("");
    expect(texto).toContain("TEC-0001 asignado a su responsable desde 2026-11-01.");
    expect(texto).toContain("TEC-0002 asignado a su responsable desde 2026-11-01.");
    for (const secreto of [MONTSE, PEPE, LUIS]) expect(texto).not.toContain(secreto);
  });

  it("repetirlo no duplica nada: avisa de que ya estaba asignado", async () => {
    const { run, salida, teams, idDe } = escenario();
    await run(...ASIGNAR_PEPE);

    const codigo = await run(...ASIGNAR_PEPE);

    expect(codigo).toBe(EXIT_CODES.ok);
    expect(salida.join("")).toContain("ya estaba asignado a ese responsable");
    expect(await teams.listByManager(await idDe(MONTSE))).toHaveLength(1);
  });

  it("un técnico con otro responsable vigente no se reasigna: lo dice y sale con error de regla", async () => {
    const { run, errores } = escenario();
    const OTRO = "44444444-dddd-4ddd-8ddd-ddddddddddd4";
    await run("asignar", "--responsable", OTRO, "--tecnico", PEPE, "--desde", "2026-11-01");

    const codigo = await run(...ASIGNAR_PEPE);

    expect(codigo).toBe(EXIT_CODES.rule);
    expect(errores.join("")).toContain("ya tiene otro responsable");
  });

  it("nadie se asigna a sí mismo", async () => {
    const { run, errores } = escenario();

    const codigo = await run(
      "asignar",
      "--responsable",
      MONTSE,
      "--tecnico",
      MONTSE,
      "--desde",
      "2026-11-01",
    );

    expect(codigo).toBe(EXIT_CODES.rule);
    expect(errores.join("")).toContain("la misma persona");
  });

  it.each([
    ["sin responsable", ["asignar", "--tecnico", PEPE, "--desde", "2026-11-01"]],
    ["sin técnicos", ["asignar", "--responsable", MONTSE, "--desde", "2026-11-01"]],
    ["sin fecha", ["asignar", "--responsable", MONTSE, "--tecnico", PEPE]],
    [
      "con una fecha que no existe",
      ["asignar", "--responsable", MONTSE, "--tecnico", PEPE, "--desde", "2026-02-30"],
    ],
    [
      "con una fecha mal escrita",
      ["asignar", "--responsable", MONTSE, "--tecnico", PEPE, "--desde", "01/11/2026"],
    ],
    [
      "con un identificador con espacios",
      ["asignar", "--responsable", "a b", "--tecnico", PEPE, "--desde", "2026-11-01"],
    ],
    ["con una opción desconocida", [...ASIGNAR_PEPE, "--forzar"]],
    ["sin orden", []],
    ["con una orden desconocida", ["borrar"]],
  ])("%s: error de uso y no escribe nada", async (_caso, argv) => {
    const { run, teams, idDe } = escenario();

    const codigo = await run(...argv);

    expect(codigo).toBe(EXIT_CODES.usage);
    expect(await teams.listByManager(await idDe(MONTSE))).toEqual([]);
  });
});

describe("equipos cerrar", () => {
  it("cierra la asociación vigente en la fecha indicada y conserva el historial", async () => {
    const { run, teams, idDe } = escenario();
    await run(...ASIGNAR_PEPE);

    const codigo = await run(
      "cerrar",
      "--responsable",
      MONTSE,
      "--tecnico",
      PEPE,
      "--hasta",
      "2026-11-20",
    );

    expect(codigo).toBe(EXIT_CODES.ok);
    const [unica] = await teams.listByManager(await idDe(MONTSE));
    expect(unica?.validTo).toBe("2026-11-20");
  });

  it("sin una asociación vigente, lo dice y sale con error de regla", async () => {
    const { run, errores } = escenario();

    const codigo = await run(
      "cerrar",
      "--responsable",
      MONTSE,
      "--tecnico",
      PEPE,
      "--hasta",
      "2026-11-20",
    );

    expect(codigo).toBe(EXIT_CODES.rule);
    expect(errores.join("")).toContain("No hay una asociación vigente");
  });

  it("una fecha de cierre que no es posterior al inicio se rechaza", async () => {
    const { run, errores } = escenario();
    await run("asignar", "--responsable", MONTSE, "--tecnico", PEPE, "--desde", "2026-11-10");

    const codigo = await run(
      "cerrar",
      "--responsable",
      MONTSE,
      "--tecnico",
      PEPE,
      "--hasta",
      "2026-11-05",
    );

    expect(codigo).toBe(EXIT_CODES.rule);
    expect(errores.join("")).toContain("posterior al inicio");
  });
});

describe("fallos inesperados", () => {
  it("un fallo del almacén sale con error interno y un mensaje genérico, sin el detalle", async () => {
    const salida: string[] = [];
    const errores: string[] = [];
    const codigo = await runTeamsCli(ASIGNAR_PEPE, {
      identity: { resolve: () => Promise.reject(new Error("conexión rechazada en 10.0.0.5")) },
      issuer: ISSUER,
      registry: new InMemoryUserRegistry(),
      teams: new InMemoryTeamRepository(),
      today: () => "2026-11-27",
      newId: () => "00000000-0000-4000-8000-000000000001",
      out: (t) => salida.push(t),
      err: (t) => errores.push(t),
    });

    expect(codigo).toBe(EXIT_CODES.failed);
    expect(errores.join("")).not.toContain("10.0.0.5");
    expect(errores.join("")).toContain("No se pudo completar la operación");
  });
});
