// Parte 12, T8 (S4, S6.8, S6.9, S8): anular_sesion, SOLO App y solo para el propio técnico. Borrado lógico de una
// sesión propia del mes abierto, con auditoría.
import { describe, expect, it } from "vitest";
import { anularSesionSalida } from "../../src/mcp/session-contracts.ts";
import { herramientasListadas } from "./catalog-harness.ts";
import {
  codigoDe,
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

async function conSesion(mundo: MundoDeSesiones, ownerId = TECNICO_ID): Promise<string> {
  const tareaId = await mundo.tarea(1, ownerId);
  const { server } = servidorDeSesiones(mundo, "tecnico", { subject: ownerId });
  const abierta = await llamar(server, "iniciar_tarea", { tarea_id: tareaId });
  mundo.reloj.ahora = FIN;
  return (abierta.structuredContent as { sesion: { id: string } }).sesion.id;
}

describe("anular_sesion: solo App", () => {
  it("el servidor la declara con visibility app", async () => {
    const { server } = servidorDeSesiones(mundoDeSesiones(), "tecnico");

    const herramienta = (await herramientasListadas(server)).find(
      (h) => h.name === "anular_sesion",
    );

    expect(herramienta?._meta?.ui?.visibility).toEqual(["app"]);
  });
});

describe("anular_sesion: borrado lógico con auditoría", () => {
  it("anula la sesión propia y deja la auditoría del valor anterior", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "anular_sesion", { sesion_id: id });

    expect(anularSesionSalida.parse(resultado.structuredContent)).toEqual({
      anulada: true,
      sesion_id: id,
    });
    expect(await mundo.sessions.findActiveById(id, TECNICO_ID)).toBeNull();
    expect(mundo.auditChanges.events()).toEqual([
      expect.objectContaining({
        action: "borrar",
        resourceType: "sesion",
        resource: id,
        after: null,
      }),
    ]);
    expect(JSON.stringify(resultado.structuredContent) + texto(resultado)).not.toContain(
      TECNICO_ID,
    );
  });

  it("anular dos veces: la segunda responde «no encontrada» y no audita otra vez", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    await llamar(server, "anular_sesion", { sesion_id: id });

    const segunda = await llamar(server, "anular_sesion", { sesion_id: id });

    expect(codigoDe(segunda)).toBe("no_encontrada");
    expect(mundo.auditChanges.events()).toHaveLength(1);
  });
});

describe("anular_sesion: entrada estricta", () => {
  it.each([
    ["un propietario", { propietario: OTRO_ID }],
    ["una hora", { fin: "2026-11-22T11:30:00.000Z" }],
    ["un campo de borrado", { borrada: true }],
  ])("rechaza %s y no anula nada", async (_caso, extra) => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "anular_sesion", { sesion_id: id, ...extra });

    expect(resultado.isError).toBe(true);
    expect(await mundo.sessions.findActiveById(id, TECNICO_ID)).not.toBeNull();
  });

  it("rechaza un identificador que no es un UUID", async () => {
    const { server } = servidorDeSesiones(mundoDeSesiones(), "tecnico");

    expect((await llamar(server, "anular_sesion", { sesion_id: "x" })).isError).toBe(true);
  });
});

describe("anular_sesion: pruebas de abuso (S6.9, D8, D11)", () => {
  it.each(ROLES_SIN_ESCRITURA)(
    "el rol %s no puede anular la sesión de un técnico",
    async (role) => {
      const mundo = mundoDeSesiones();
      const id = await conSesion(mundo);
      const { server } = servidorDeSesiones(mundo, role);

      const resultado = await llamar(server, "anular_sesion", { sesion_id: id });

      expect(codigoDe(resultado)).toBe("no_autorizado");
      expect(await mundo.sessions.findActiveById(id, TECNICO_ID)).not.toBeNull();
      expect(mundo.auditChanges.events()).toEqual([]);
    },
  );

  it("la sesión de otro técnico y una inexistente responden igual, «no encontrada»", async () => {
    const mundo = mundoDeSesiones();
    const ajena = await conSesion(mundo, OTRO_ID);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const deOtro = await llamar(server, "anular_sesion", { sesion_id: ajena });
    const inexistente = await llamar(server, "anular_sesion", {
      sesion_id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c",
    });

    expect(codigoDe(deOtro)).toBe("no_encontrada");
    expect(deOtro.structuredContent).toEqual(inexistente.structuredContent);
    expect(await mundo.sessions.findActiveById(ajena, OTRO_ID)).not.toBeNull();
  });

  it("con el mes cerrado se rechaza con el error genérico", async () => {
    let abierto = true;
    const mundo = mundoDeSesiones({ mesAbierto: () => Promise.resolve(abierto) });
    const id = await conSesion(mundo);
    abierto = false;
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "anular_sesion", { sesion_id: id });

    expect(codigoDe(resultado)).toBe("no_autorizado");
    expect(mensajeDe(resultado)).toBe("No tienes permiso para esta operación.");
    expect(await mundo.sessions.findActiveById(id, TECNICO_ID)).not.toBeNull();
  });
});
