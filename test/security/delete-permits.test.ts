// Parte 5, C5 (V4.3 y decisión D-1): permiso de borrado emitido por el servidor, de un solo uso, ligado a
// usuario y tarea, con caducidad de 2 minutos. Presentar un permiso lo gasta siempre, sea válido o no: no se
// puede reintentar ni probar contra otra tarea (INT-002).
import { describe, expect, it } from "vitest";
import { createDeletePermits, scopedDeletePermits } from "../../src/security/delete-permits.ts";

const ANA = "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const OTRO = "1111aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TAREA = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";
const OTRA_TAREA = "4a9c6b3f-7d2e-4fab-9c8a-3e5d7f9b1c2d";
const SESION = "sesion-1";
const OTRA_SESION = "sesion-2";
const INICIO = new Date("2026-11-22T10:00:00.000Z");

function conReloj() {
  let ahora = INICIO;
  const permisos = createDeletePermits({ now: () => ahora });
  return {
    permisos,
    avanzar: (ms: number) => {
      ahora = new Date(ahora.getTime() + ms);
    },
  };
}

describe("C5: permisos de borrado", () => {
  it("emite un permiso opaco de 43 caracteres base64url que caduca a los 2 minutos", () => {
    const { permisos } = conReloj();

    const { token, expiresAt } = permisos.issue(ANA, TAREA, SESION);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt.toISOString()).toBe("2026-11-22T10:02:00.000Z");
  });

  it("dos permisos seguidos son distintos", () => {
    const { permisos } = conReloj();

    expect(permisos.issue(ANA, TAREA, SESION).token).not.toBe(
      permisos.issue(ANA, TAREA, SESION).token,
    );
  });

  it("un permiso válido se acepta una sola vez", () => {
    const { permisos } = conReloj();
    const { token } = permisos.issue(ANA, TAREA, SESION);

    expect(permisos.consume(ANA, TAREA, token, SESION)).toBe(true);
    expect(permisos.consume(ANA, TAREA, token, SESION)).toBe(false);
  });

  it("vale justo hasta el instante de caducidad, y después no", () => {
    const { permisos, avanzar } = conReloj();
    const a = permisos.issue(ANA, TAREA, SESION).token;
    const b = permisos.issue(ANA, OTRA_TAREA, SESION).token;

    avanzar(120_000);
    expect(permisos.consume(ANA, TAREA, a, SESION)).toBe(true);
    avanzar(1);
    expect(permisos.consume(ANA, OTRA_TAREA, b, SESION)).toBe(false);
  });

  it.each([
    ["otra tarea", ANA, OTRA_TAREA],
    ["otro usuario", OTRO, TAREA],
  ])("se deniega con %s, y queda gastado", (_caso, sujeto, tarea) => {
    const { permisos } = conReloj();
    const { token } = permisos.issue(ANA, TAREA, SESION);

    expect(permisos.consume(sujeto, tarea, token, SESION)).toBe(false);
    expect(permisos.consume(ANA, TAREA, token, SESION)).toBe(false);
  });

  it("un permiso inventado se deniega", () => {
    const { permisos } = conReloj();
    permisos.issue(ANA, TAREA, SESION);

    expect(permisos.consume(ANA, TAREA, "A".repeat(43), SESION)).toBe(false);
  });
});

// Avisos R1/R3-permit-store-unbounded-within-ttl (revisión de la PR B): como mucho un permiso vivo por usuario
// y tarea. Pedir otro anula el anterior, así que pedir permisos sin parar no hace crecer el almacén.
describe("C5: un permiso vivo por usuario y tarea", () => {
  it("emitir otro permiso para la misma tarea anula el anterior", () => {
    const { permisos } = conReloj();
    const viejo = permisos.issue(ANA, TAREA, SESION).token;
    const nuevo = permisos.issue(ANA, TAREA, SESION).token;

    expect(permisos.consume(ANA, TAREA, viejo, SESION)).toBe(false);
    expect(permisos.consume(ANA, TAREA, nuevo, SESION)).toBe(true);
  });

  it("los permisos de tareas distintas conviven", () => {
    const { permisos } = conReloj();
    const a = permisos.issue(ANA, TAREA, SESION).token;
    const b = permisos.issue(ANA, OTRA_TAREA, SESION).token;

    expect(permisos.consume(ANA, TAREA, a, SESION)).toBe(true);
    expect(permisos.consume(ANA, OTRA_TAREA, b, SESION)).toBe(true);
  });

  it("mil peticiones para la misma tarea dejan un solo permiso vivo", () => {
    const { permisos } = conReloj();
    for (let i = 0; i < 1000; i++) permisos.issue(ANA, TAREA, SESION);

    expect(permisos.outstanding()).toBe(1);
  });
});

// Parte 7, C9 (D-5): el permiso queda ligado también a la sesión de Keycloak (`sid`) que lo pidió. Robado
// o reenviado desde otra sesión de la misma persona, no sirve, y queda gastado.
describe("C9: permiso ligado a la sesión", () => {
  it("no se puede gastar desde otra sesión de la misma persona, y queda gastado", () => {
    const { permisos } = conReloj();
    const { token } = permisos.issue(ANA, TAREA, SESION);

    expect(permisos.consume(ANA, TAREA, token, OTRA_SESION)).toBe(false);
    expect(permisos.consume(ANA, TAREA, token, SESION)).toBe(false);
  });

  it("emitido en una sesión, no se puede gastar con un token sin sesión, ni al revés", () => {
    const { permisos } = conReloj();
    const conSesion = permisos.issue(ANA, TAREA, SESION).token;
    const sinSesion = permisos.issue(ANA, OTRA_TAREA, undefined).token;

    expect(permisos.consume(ANA, TAREA, conSesion, undefined)).toBe(false);
    expect(permisos.consume(ANA, OTRA_TAREA, sinSesion, SESION)).toBe(false);
  });

  it("control positivo: en la misma sesión, se gasta", () => {
    const { permisos } = conReloj();
    const { token } = permisos.issue(ANA, TAREA, SESION);

    expect(permisos.consume(ANA, TAREA, token, SESION)).toBe(true);
  });
});

// Presupuestos (Parte 11): el borrado de presupuestos usa este mismo almacén, con el tipo de recurso como parte
// de aquello a lo que queda ligado el permiso. Un permiso de tarea no sirve para un presupuesto con el mismo
// identificador, ni al revés.
describe("permisos por tipo de recurso", () => {
  const PRESUPUESTO = TAREA;

  it("un permiso del tipo indicado se emite y se gasta una sola vez", () => {
    const { permisos } = conReloj();
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const { token, expiresAt } = presupuestos.issue(ANA, PRESUPUESTO, SESION);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt.toISOString()).toBe("2026-11-22T10:02:00.000Z");
    expect(presupuestos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(true);
    expect(presupuestos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(false);
  });

  it("un permiso de tarea no sirve para un presupuesto con el mismo identificador, y queda gastado", () => {
    const { permisos } = conReloj();
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const { token } = permisos.issue(ANA, PRESUPUESTO, SESION);

    expect(presupuestos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(false);
    expect(permisos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(false);
  });

  it("un permiso de presupuesto no sirve para una tarea con el mismo identificador, y queda gastado", () => {
    const { permisos } = conReloj();
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const { token } = presupuestos.issue(ANA, PRESUPUESTO, SESION);

    expect(permisos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(false);
    expect(presupuestos.consume(ANA, PRESUPUESTO, token, SESION)).toBe(false);
  });

  it("un permiso de tarea y uno de presupuesto del mismo identificador conviven", () => {
    const { permisos } = conReloj();
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const deTarea = permisos.issue(ANA, PRESUPUESTO, SESION).token;
    const dePresupuesto = presupuestos.issue(ANA, PRESUPUESTO, SESION).token;

    expect(permisos.consume(ANA, PRESUPUESTO, deTarea, SESION)).toBe(true);
    expect(presupuestos.consume(ANA, PRESUPUESTO, dePresupuesto, SESION)).toBe(true);
  });

  it("conserva la persona, la sesión, la caducidad y un solo permiso vivo por presupuesto", () => {
    const { permisos, avanzar } = conReloj();
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const viejo = presupuestos.issue(ANA, PRESUPUESTO, SESION).token;
    const nuevo = presupuestos.issue(ANA, PRESUPUESTO, SESION).token;
    const deOtraPersona = presupuestos.issue(ANA, OTRA_TAREA, SESION).token;
    const deOtraSesion = presupuestos.issue(OTRO, OTRA_TAREA, SESION).token;
    const caducable = presupuestos.issue(OTRO, PRESUPUESTO, SESION).token;

    expect(presupuestos.consume(ANA, PRESUPUESTO, viejo, SESION)).toBe(false);
    expect(presupuestos.consume(OTRO, PRESUPUESTO, nuevo, SESION)).toBe(false);
    expect(presupuestos.consume(OTRO, OTRA_TAREA, deOtraPersona, SESION)).toBe(false);
    expect(presupuestos.consume(OTRO, OTRA_TAREA, deOtraSesion, OTRA_SESION)).toBe(false);
    avanzar(120_001);
    expect(presupuestos.consume(OTRO, PRESUPUESTO, caducable, SESION)).toBe(false);
  });
});

// Sesiones de trabajo (Parte 12): anular_sesion usa este almacén con el prefijo propio «sesion»: un permiso de
// tarea o de presupuesto no sirve para una sesión con el mismo identificador, ni al revés, y los tres conviven.
describe("permisos de sesión de trabajo", () => {
  const ID = TAREA;

  it("un permiso de tarea o de presupuesto no sirve para una sesión, y queda gastado", () => {
    const { permisos } = conReloj();
    const sesiones = scopedDeletePermits(permisos, "sesion");
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const deTarea = permisos.issue(ANA, ID, SESION).token;
    const dePresupuesto = presupuestos.issue(ANA, ID, SESION).token;

    expect(sesiones.consume(ANA, ID, deTarea, SESION)).toBe(false);
    expect(sesiones.consume(ANA, ID, dePresupuesto, SESION)).toBe(false);
    expect(permisos.consume(ANA, ID, deTarea, SESION)).toBe(false);
    expect(presupuestos.consume(ANA, ID, dePresupuesto, SESION)).toBe(false);
  });

  it("un permiso de sesión no sirve para una tarea ni para un presupuesto con el mismo identificador", () => {
    const { permisos } = conReloj();
    const sesiones = scopedDeletePermits(permisos, "sesion");
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const token = sesiones.issue(ANA, ID, SESION).token;

    expect(permisos.consume(ANA, ID, token, SESION)).toBe(false);
    expect(presupuestos.consume(ANA, ID, token, SESION)).toBe(false);
    expect(sesiones.consume(ANA, ID, token, SESION)).toBe(false);
  });

  it("los tres permisos del mismo identificador conviven y cada uno solo sirve a lo suyo", () => {
    const { permisos } = conReloj();
    const sesiones = scopedDeletePermits(permisos, "sesion");
    const presupuestos = scopedDeletePermits(permisos, "presupuesto");
    const deTarea = permisos.issue(ANA, ID, SESION).token;
    const dePresupuesto = presupuestos.issue(ANA, ID, SESION).token;
    const deSesion = sesiones.issue(ANA, ID, SESION).token;

    expect(sesiones.consume(ANA, ID, deSesion, SESION)).toBe(true);
    expect(presupuestos.consume(ANA, ID, dePresupuesto, SESION)).toBe(true);
    expect(permisos.consume(ANA, ID, deTarea, SESION)).toBe(true);
  });
});
