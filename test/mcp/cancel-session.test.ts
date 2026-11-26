// Parte 12, T8 (S4, S6.8, S6.9, S8): anular_sesion, SOLO App y solo para el propio técnico, en DOS PASOS como
// borrar_tarea (CLAUDE.md: confirmación humana en interfaz confiable para los borrados). Primer paso, sin
// permiso: la política comprueba que se puede anular y el servidor emite un permiso de un solo uso, ligado a
// persona, sesión de trabajo y sesión de Keycloak, que caduca a los 2 minutos. Segundo paso, con el permiso:
// lo gasta y el servicio revalida antes del borrado lógico y su auditoría.
import { describe, expect, it } from "vitest";
import { errorHerramienta } from "../../src/mcp/contracts.ts";
import { anularSesionSalida } from "../../src/mcp/session-contracts.ts";
import { scopedDeletePermits } from "../../src/security/delete-permits.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { emisor, LEER_Y_ESCRIBIR } from "../auth/protected-server.ts";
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
import { texto, type ResultadoHerramienta } from "./tool-harness.ts";

const FIN = new Date("2026-11-22T11:00:00.000Z");
const INVENTADO = "A".repeat(43);

async function conSesion(mundo: MundoDeSesiones, ownerId = TECNICO_ID): Promise<string> {
  const tareaId = await mundo.tarea(1, ownerId);
  const { server } = servidorDeSesiones(mundo, "tecnico", { subject: ownerId });
  const abierta = await llamar(server, "iniciar_tarea", { tarea_id: tareaId });
  mundo.reloj.ahora = FIN;
  return (abierta.structuredContent as { sesion: { id: string } }).sesion.id;
}

// Primer paso: pide el permiso. Devuelve el resultado completo y, si se emitió, el permiso.
async function pedirPermiso(
  server: Parameters<typeof llamar>[0],
  sesionId: string,
): Promise<{ resultado: ResultadoHerramienta; permiso: string }> {
  const resultado = await llamar(server, "anular_sesion", { sesion_id: sesionId });
  const permiso = (resultado.structuredContent as { confirmacion?: string }).confirmacion ?? "";
  return { resultado, permiso };
}

const confirmar = (server: Parameters<typeof llamar>[0], sesionId: string, permiso: string) =>
  llamar(server, "anular_sesion", { sesion_id: sesionId, confirmacion: permiso });

async function sigueAhi(mundo: MundoDeSesiones, id: string, ownerId = TECNICO_ID) {
  return (await mundo.sessions.findActiveById(id, ownerId)) !== null;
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

describe("anular_sesion: paso 1, pedir el permiso", () => {
  it("sin permiso no borra nada ni audita: emite un permiso de un solo uso que caduca a los 2 minutos", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const { resultado, permiso } = await pedirPermiso(server, id);

    const salida = anularSesionSalida.parse(resultado.structuredContent);
    expect(salida).toEqual({
      status: "confirmacion_requerida",
      confirmacion: permiso,
      caduca_en: "2026-11-22T11:02:00.000Z",
    });
    expect(permiso).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await sigueAhi(mundo, id)).toBe(true);
    expect(mundo.auditChanges.events()).toEqual([]);
  });

  it("el permiso va solo en los datos estructurados, nunca en el texto que podría ver el modelo", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const { resultado, permiso } = await pedirPermiso(server, id);

    expect(texto(resultado)).toBe("Confirma la anulación en la App.");
    expect(texto(resultado)).not.toContain(permiso);
  });

  it.each(ROLES_SIN_ESCRITURA)(
    "el rol %s no consigue permiso: no_autorizado y no se emite nada",
    async (role) => {
      const mundo = mundoDeSesiones();
      const id = await conSesion(mundo);
      const { server } = servidorDeSesiones(mundo, role);

      const resultado = await llamar(server, "anular_sesion", { sesion_id: id });

      expect(codigoDe(resultado)).toBe("no_autorizado");
      expect(mundo.permits.outstanding()).toBe(0);
      expect(await sigueAhi(mundo, id)).toBe(true);
    },
  );

  it("la sesión de otro técnico y una inexistente responden igual y no emiten permiso", async () => {
    const mundo = mundoDeSesiones();
    const ajena = await conSesion(mundo, OTRO_ID);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const deOtro = await llamar(server, "anular_sesion", { sesion_id: ajena });
    const inexistente = await llamar(server, "anular_sesion", {
      sesion_id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c",
    });

    expect(codigoDe(deOtro)).toBe("no_encontrada");
    expect(deOtro.structuredContent).toEqual(inexistente.structuredContent);
    expect(mundo.permits.outstanding()).toBe(0);
    expect(await sigueAhi(mundo, ajena, OTRO_ID)).toBe(true);
  });

  it("con el mes cerrado no se emite permiso: error genérico", async () => {
    let abierto = true;
    const mundo = mundoDeSesiones({ mesAbierto: () => Promise.resolve(abierto) });
    const id = await conSesion(mundo);
    abierto = false;
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "anular_sesion", { sesion_id: id });

    expect(codigoDe(resultado)).toBe("no_autorizado");
    expect(mensajeDe(resultado)).toBe("No tienes permiso para esta operación.");
    expect(mundo.permits.outstanding()).toBe(0);
  });
});

describe("anular_sesion: paso 2, confirmar con el permiso", () => {
  it("anula la sesión propia, devuelve el resultado y deja la auditoría del valor anterior en audit_changes", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);

    const resultado = await confirmar(server, id, permiso);

    expect(anularSesionSalida.parse(resultado.structuredContent)).toEqual({
      status: "anulada",
      sesion_id: id,
    });
    expect(await sigueAhi(mundo, id)).toBe(false);
    expect(mundo.auditChanges.events()).toEqual([
      expect.objectContaining({
        action: "borrar",
        resourceType: "sesion",
        resource: id,
        actor: TECNICO_ID,
        after: null,
      }),
    ]);
    expect(JSON.stringify(resultado.structuredContent) + texto(resultado)).not.toContain(
      TECNICO_ID,
    );
  });

  it("con el mes cerrado entre los dos pasos, el servicio lo revalida y no borra", async () => {
    let abierto = true;
    const mundo = mundoDeSesiones({ mesAbierto: () => Promise.resolve(abierto) });
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);
    abierto = false;

    const resultado = await confirmar(server, id, permiso);

    expect(codigoDe(resultado)).toBe("no_autorizado");
    expect(await sigueAhi(mundo, id)).toBe(true);
    expect(mundo.auditChanges.events()).toEqual([]);
  });
});

describe("anular_sesion: un permiso que no vale responde igual y la sesión sigue ahí", () => {
  const MENSAJE = "La confirmación ha caducado o no es válida. Vuelve a intentarlo.";

  async function intentar(
    preparar: (m: MundoDeSesiones, id: string, permiso: string) => void | Promise<void>,
  ) {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);
    await preparar(mundo, id, permiso);
    const resultado = await confirmar(server, id, permiso);
    return { mundo, id, resultado };
  }

  const inventado = async () => {
    const { resultado } = await intentar(() => undefined).then(async ({ mundo, id }) => {
      const { server } = servidorDeSesiones(mundo, "tecnico");
      return { resultado: await confirmar(server, id, INVENTADO) };
    });
    return resultado;
  };

  it("sin permiso válido (inventado): confirmacion_requerida y no borra", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await confirmar(server, id, INVENTADO);

    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "confirmacion_requerida",
      mensaje: MENSAJE,
    });
    expect(await sigueAhi(mundo, id)).toBe(true);
    expect(mundo.auditChanges.events()).toEqual([]);
  });

  it("reutilizar el permiso no sirve: el primer uso borra, el segundo responde como uno inventado", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);
    await confirmar(server, id, permiso);

    const segundo = await confirmar(server, id, permiso);

    expect(segundo.structuredContent).toEqual((await inventado()).structuredContent);
    expect(mundo.auditChanges.events()).toHaveLength(1);
  });

  it("un permiso gastado contra otra sesión no se puede reintentar contra la buena", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);

    await confirmar(server, "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c", permiso);
    const resultado = await confirmar(server, id, permiso);

    expect(codigoDe(resultado)).toBe("confirmacion_requerida");
    expect(await sigueAhi(mundo, id)).toBe(true);
  });

  it("un permiso caducado (más de 2 minutos) no sirve", async () => {
    const { mundo, id, resultado } = await intentar((m) => {
      m.reloj.ahora = new Date(FIN.getTime() + 120_001);
    });

    expect(codigoDe(resultado)).toBe("confirmacion_requerida");
    expect(mensajeDe(resultado)).toBe(MENSAJE);
    expect(await sigueAhi(mundo, id)).toBe(true);
  });

  it("un permiso emitido para una TAREA con ese mismo identificador no sirve", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const deTarea = mundo.permits.issue(TECNICO_ID, id, undefined).token;

    const resultado = await confirmar(server, id, deTarea);

    expect(codigoDe(resultado)).toBe("confirmacion_requerida");
    expect(await sigueAhi(mundo, id)).toBe(true);
  });

  it("un permiso emitido para un PRESUPUESTO con ese mismo identificador no sirve", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const dePresupuesto = scopedDeletePermits(mundo.permits, "presupuesto").issue(
      TECNICO_ID,
      id,
      undefined,
    ).token;

    const resultado = await confirmar(server, id, dePresupuesto);

    expect(codigoDe(resultado)).toBe("confirmacion_requerida");
    expect(await sigueAhi(mundo, id)).toBe(true);
  });

  it("el permiso de sesión no sirve para borrar una tarea ni un presupuesto con ese identificador", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const { permiso } = await pedirPermiso(server, id);

    expect(mundo.permits.consume(TECNICO_ID, id, permiso, undefined)).toBe(false);
    const { permiso: otro } = await pedirPermiso(server, id);
    expect(
      scopedDeletePermits(mundo.permits, "presupuesto").consume(TECNICO_ID, id, otro, undefined),
    ).toBe(false);
  });

  it("un permiso de otra persona no sirve y la sesión sigue ahí", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const deOtro = scopedDeletePermits(mundo.permits, "sesion").issue(OTRO_ID, id, undefined).token;

    const resultado = await confirmar(server, id, deOtro);

    expect(codigoDe(resultado)).toBe("confirmacion_requerida");
    expect(await sigueAhi(mundo, id)).toBe(true);
  });

  it("el permiso pedido por otra persona sobre la sesión de un técnico: no emite nada", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico", { subject: OTRO_ID });

    const { resultado } = await pedirPermiso(server, id);

    expect(codigoDe(resultado)).toBe("no_encontrada");
    expect(mundo.permits.outstanding()).toBe(0);
  });

  it("un permiso pedido en una sesión de Keycloak no sirve desde otra (sid)", async () => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");
    const enSesion = (sid: string) => ({
      authorization: `Bearer ${emisor.firmar(
        emisor.datos({
          scope: LEER_Y_ESCRIBIR,
          sub: "sintetico-1",
          sid,
          realm_access: { roles: ["tecnico"] },
        }),
      )}`,
    });
    const llamarEn = async (sid: string, args: Record<string, unknown>) =>
      (
        (
          await callModern(
            server,
            "tools/call",
            { name: "anular_sesion", arguments: args },
            "anular_sesion",
            enSesion(sid),
          )
        ).message as { result: ResultadoHerramienta }
      ).result;
    const paso1 = await llamarEn("sid-1", { sesion_id: id });
    const permiso = (paso1.structuredContent as { confirmacion: string }).confirmacion;

    const desdeOtra = await llamarEn("sid-2", { sesion_id: id, confirmacion: permiso });

    expect(codigoDe(desdeOtra)).toBe("confirmacion_requerida");
    expect(await sigueAhi(mundo, id)).toBe(true);
    // Control positivo: en la misma sesión de Keycloak, con un permiso nuevo, sí borra.
    const nuevo = await llamarEn("sid-1", { sesion_id: id });
    const permisoNuevo = (nuevo.structuredContent as { confirmacion: string }).confirmacion;
    const ok = await llamarEn("sid-1", { sesion_id: id, confirmacion: permisoNuevo });
    expect(ok.isError).not.toBe(true);
    expect(await sigueAhi(mundo, id)).toBe(false);
  });

  it("todas las causas responden con el mismo mensaje", async () => {
    const caducado = await intentar((m) => {
      m.reloj.ahora = new Date(FIN.getTime() + 120_001);
    });

    expect(caducado.resultado.structuredContent).toEqual((await inventado()).structuredContent);
  });
});

describe("anular_sesion: entrada estricta", () => {
  it.each([
    ["un propietario", { propietario: OTRO_ID }],
    ["una hora", { fin: "2026-11-22T11:30:00.000Z" }],
    ["un campo de borrado", { borrada: true }],
    ["un booleano de confirmado, que no prueba intención", { confirmado: true }],
    ["una confirmación demasiado corta", { confirmacion: "abc" }],
    ["una confirmación booleana", { confirmacion: true }],
  ])("rechaza %s y no anula nada", async (_caso, extra) => {
    const mundo = mundoDeSesiones();
    const id = await conSesion(mundo);
    const { server } = servidorDeSesiones(mundo, "tecnico");

    const resultado = await llamar(server, "anular_sesion", { sesion_id: id, ...extra });

    expect(resultado.isError).toBe(true);
    expect(await sigueAhi(mundo, id)).toBe(true);
    expect(mundo.auditChanges.events()).toEqual([]);
  });

  it("rechaza un identificador que no es un UUID", async () => {
    const { server } = servidorDeSesiones(mundoDeSesiones(), "tecnico");

    expect((await llamar(server, "anular_sesion", { sesion_id: "x" })).isError).toBe(true);
  });
});

describe("anular_sesion: pruebas de abuso con permiso válido (S6.9, D8, D11)", () => {
  it.each(ROLES_SIN_ESCRITURA)(
    "el rol %s no anula la sesión de un técnico ni con un permiso emitido para ella",
    async (role) => {
      const mundo = mundoDeSesiones();
      const id = await conSesion(mundo);
      const permiso = scopedDeletePermits(mundo.permits, "sesion").issue(
        TECNICO_ID,
        id,
        undefined,
      ).token;
      const { server } = servidorDeSesiones(mundo, role);

      const resultado = await confirmar(server, id, permiso);

      expect(resultado.isError).toBe(true);
      expect(await sigueAhi(mundo, id)).toBe(true);
      expect(mundo.auditChanges.events()).toEqual([]);
    },
  );
});
