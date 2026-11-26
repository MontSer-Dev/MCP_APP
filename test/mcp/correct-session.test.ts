// Parte 12, T8 (S4, S6.8, S6.9, S8): corregir_sesion, SOLO App y solo para el propio técnico. Cambia el inicio
// o el fin (ISO UTC) de una sesión propia del mes abierto y deja auditoría con valor anterior y nuevo.
import { describe, expect, it } from "vitest";
import { corregirSesionSalida } from "../../src/mcp/session-contracts.ts";
import { herramientasListadas } from "./catalog-harness.ts";
import {
  codigoDe,
  idDeTarea,
  INICIO,
  llamar,
  mensajeDe,
  mundoDeSesiones,
  OTRO_ID,
  ROLES_SIN_ESCRITURA,
  servidorDeSesiones,
  TECNICO_ID,
  type MundoDeSesiones,
} from "./session-harness.ts";
import { texto } from "./tool-harness.ts";

const FIN = new Date("2026-11-22T11:00:00.000Z");
const TARDE = new Date("2026-11-22T18:00:00.000Z");

// Una sesión propia cerrada de 9:00 a 11:00, con el reloj ya a las 18:00.
async function conSesionCerrada(mundo: MundoDeSesiones, ownerId = TECNICO_ID, n = 1) {
  const tareaId = await mundo.tarea(n, ownerId);
  const { server } = servidorDeSesiones(mundo, "tecnico", { subject: ownerId });
  await llamar(server, "iniciar_tarea", { tarea_id: tareaId });
  mundo.reloj.ahora = FIN;
  const parada = await llamar(server, "parar_tarea", { tarea_id: tareaId });
  mundo.reloj.ahora = TARDE;
  const id = (parada.structuredContent as { sesion: { id: string } }).sesion.id;
  return { id, tareaId };
}

describe("corregir_sesion: solo App", () => {
  it("el servidor la declara con visibility app", async () => {
    const { server } = servidorDeSesiones(mundoDeSesiones(), "tecnico");

    const herramienta = (await herramientasListadas(server)).find(
      (h) => h.name === "corregir_sesion",
    );

    expect(herramienta?._meta?.ui?.visibility).toEqual(["app"]);
  });
});

describe("corregir_sesion: cambia inicio o fin con auditoría", () => {
  it("cambia el fin, devuelve la sesión y audita el valor anterior y el nuevo", async () => {
    const mundo = mundoDeSesiones();
    const { id, tareaId } = await conSesionCerrada(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: id,
      fin: "2026-11-22T11:30:00.000Z",
    });

    const { sesion } = corregirSesionSalida.parse(resultado.structuredContent);
    expect(sesion).toEqual({
      id,
      tarea_id: tareaId,
      inicio: INICIO.toISOString(),
      fin: "2026-11-22T11:30:00.000Z",
      en_marcha: false,
      revisar: false,
    });
    expect(mundo.auditChanges.events()).toEqual([
      expect.objectContaining({
        action: "corregir",
        resourceType: "sesion",
        resource: id,
        before: { endedAt: FIN.toISOString() },
        after: { endedAt: "2026-11-22T11:30:00.000Z" },
      }),
    ]);
  });

  it("cambia el inicio", async () => {
    const mundo = mundoDeSesiones();
    const { id } = await conSesionCerrada(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: id,
      inicio: "2026-11-22T08:00:00.000Z",
    });

    expect(corregirSesionSalida.parse(resultado.structuredContent).sesion.inicio).toBe(
      "2026-11-22T08:00:00.000Z",
    );
  });

  it("no revela el identificador interno del propietario", async () => {
    const mundo = mundoDeSesiones();
    const { id } = await conSesionCerrada(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: id,
      fin: "2026-11-22T11:30:00.000Z",
    });

    expect(JSON.stringify(resultado.structuredContent) + texto(resultado)).not.toContain(
      TECNICO_ID,
    );
  });
});

describe("corregir_sesion: entrada estricta", () => {
  it.each([
    ["sin inicio ni fin", {}],
    ["un fin con zona horaria distinta de UTC", { fin: "2026-11-22T12:30:00+01:00" }],
    ["un fin que no es una fecha", { fin: "ayer por la tarde" }],
    ["un propietario", { fin: "2026-11-22T11:30:00.000Z", propietario: OTRO_ID }],
    ["una tarea", { fin: "2026-11-22T11:30:00.000Z", tarea_id: idDeTarea(2) }],
    ["un campo de borrado", { fin: "2026-11-22T11:30:00.000Z", borrada: true }],
  ])("rechaza %s y no cambia nada", async (_caso, extra) => {
    const mundo = mundoDeSesiones();
    const { id } = await conSesionCerrada(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", { sesion_id: id, ...extra });

    expect(resultado.isError).toBe(true);
    expect((await mundo.sessions.findActiveById(id, TECNICO_ID))?.endedAt).toEqual(FIN);
    expect(mundo.auditChanges.events()).toEqual([]);
  });

  it("rechaza un identificador de sesión que no es un UUID", async () => {
    const { server } = servidorDeSesiones(mundoDeSesiones(), "tecnico");

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: "no-es-un-uuid",
      fin: "2026-11-22T11:30:00.000Z",
    });

    expect(resultado.isError).toBe(true);
  });
});

describe("corregir_sesion: reglas del dominio", () => {
  it.each([
    ["un fin anterior al inicio", { fin: "2026-11-22T08:00:00.000Z" }],
    ["un fin en el futuro", { fin: "2026-11-22T18:00:00.001Z" }],
    ["un inicio en el futuro", { inicio: "2030-01-01T00:00:00.000Z" }],
  ])("rechaza %s con entrada_invalida", async (_caso, cambios) => {
    const mundo = mundoDeSesiones();
    const { id } = await conSesionCerrada(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", { sesion_id: id, ...cambios });

    expect(codigoDe(resultado)).toBe("entrada_invalida");
    expect(mundo.auditChanges.events()).toEqual([]);
  });

  it("rechaza una corrección que dejaría más de dos tareas en marcha a la vez", async () => {
    const mundo = mundoDeSesiones();
    const { server } = servidorDeSesiones(mundo, "tecnico");
    for (const n of [1, 2, 3]) await mundo.tarea(n);
    await llamar(server, "iniciar_tarea", { tarea_id: idDeTarea(1) });
    await llamar(server, "iniciar_tarea", { tarea_id: idDeTarea(2) });
    mundo.reloj.ahora = FIN;
    await llamar(server, "parar_tarea", { tarea_id: idDeTarea(1) });
    await llamar(server, "parar_tarea", { tarea_id: idDeTarea(2) });
    mundo.reloj.ahora = new Date("2026-11-22T12:00:00.000Z");
    const tercera = await llamar(server, "iniciar_tarea", { tarea_id: idDeTarea(3) });
    const id = (tercera.structuredContent as { sesion: { id: string } }).sesion.id;
    mundo.reloj.ahora = TARDE;

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: id,
      inicio: "2026-11-22T09:30:00.000Z",
    });

    expect(codigoDe(resultado)).toBe("limite_alcanzado");
    expect(mundo.auditChanges.events()).toEqual([]);
  });
});

describe("corregir_sesion: pruebas de abuso (S6.9, D8, D11)", () => {
  it.each(ROLES_SIN_ESCRITURA)(
    "el rol %s no puede corregir la sesión de un técnico",
    async (role) => {
      const mundo = mundoDeSesiones();
      const { id } = await conSesionCerrada(mundo);
      const { server } = servidorDeSesiones(mundo, role);

      const resultado = await llamar(server, "corregir_sesion", {
        sesion_id: id,
        fin: "2026-11-22T11:30:00.000Z",
      });

      expect(codigoDe(resultado)).toBe("no_autorizado");
      expect((await mundo.sessions.findActiveById(id, TECNICO_ID))?.endedAt).toEqual(FIN);
      expect(mundo.auditChanges.events()).toEqual([]);
    },
  );

  it("la sesión de otro técnico y una inexistente responden igual, «no encontrada»", async () => {
    const mundo = mundoDeSesiones();
    const ajena = await conSesionCerrada(mundo, OTRO_ID);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const cambios = { fin: "2026-11-22T11:30:00.000Z" };

    const deOtro = await llamar(server, "corregir_sesion", { sesion_id: ajena.id, ...cambios });
    const inexistente = await llamar(server, "corregir_sesion", {
      sesion_id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c",
      ...cambios,
    });

    expect(codigoDe(deOtro)).toBe("no_encontrada");
    expect(deOtro.structuredContent).toEqual(inexistente.structuredContent);
    expect((await mundo.sessions.findActiveById(ajena.id, OTRO_ID))?.endedAt).toEqual(FIN);
  });

  it("con el mes cerrado se rechaza con el error genérico para el propio técnico", async () => {
    let abierto = true;
    const mundo = mundoDeSesiones({ mesAbierto: () => Promise.resolve(abierto) });
    const { id } = await conSesionCerrada(mundo);
    abierto = false;
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "corregir_sesion", {
      sesion_id: id,
      fin: "2026-11-22T11:30:00.000Z",
    });

    expect(codigoDe(resultado)).toBe("no_autorizado");
    expect(mensajeDe(resultado)).toBe("No tienes permiso para esta operación.");
    expect(mundo.auditChanges.events()).toEqual([]);
  });
});
