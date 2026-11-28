// Parte 12 (S4 consultar_horas, S8, D1, D2): `consultar_horas` (Modelo y App, lectura). Horas dentro del ámbito
// del rol con los campos autorizados; Dirección recibe resúmenes salvo motivo auditado. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { ConsultarHorasSalida } from "../../src/mcp/hours-contracts.ts";
import {
  CLIENTE_A,
  CLIENTE_B,
  codigoDe,
  en,
  llamar,
  mundoDeHoras,
  OTRO_ID,
  PRESUPUESTO_A,
  servidorDeHoras,
  TECNICO_ID,
  texto,
} from "./hours-harness.ts";

const SEMANA = { desde: "2026-06-08", hasta: "2026-06-14" };
const salida = (r: { structuredContent?: unknown }): ConsultarHorasSalida =>
  r.structuredContent as ConsultarHorasSalida;

async function escenario() {
  const m = mundoDeHoras();
  m.tecnico(TECNICO_ID, "TEC-0001");
  m.tecnico(OTRO_ID, "TEC-0002");
  const a = await m.tarea(1, TECNICO_ID, { clientId: CLIENTE_A, budgetId: PRESUPUESTO_A });
  const b = await m.tarea(2, TECNICO_ID, { clientId: CLIENTE_B });
  const ajena = await m.tarea(3, OTRO_ID, { clientId: CLIENTE_B });
  await m.sesion(a, en(9, 7), en(9, 9)); // 9:00-11:00 en Madrid
  await m.sesion(b, en(9, 8), en(9, 10)); // 10:00-12:00 en Madrid
  await m.sesion(ajena, en(9, 7), en(9, 8));
  return { m, a, b, ajena };
}

describe("consultar_horas: el técnico ve lo suyo", () => {
  it("devuelve filas con alias, vínculos del catálogo, horas imputadas y reales (ejemplo del plan: 1,5 h y 1,5 h)", async () => {
    const { m, a, b } = await escenario();

    const r = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", SEMANA);

    expect(r.isError).not.toBe(true);
    const s = salida(r);
    if (s.tipo !== "detalle") throw new Error("se esperaba detalle");
    expect(s.filas).toEqual([
      {
        alias: "TEC-0001",
        tarea_id: a.id,
        tarea_titulo: "Tarea sintética 1",
        cliente_nombre: null,
        subcliente_nombre: null,
        proyecto_nombre: null,
        bloque_nombre: null,
        presupuesto_numero: null,
        contenido_sospechoso: false,
        cliente_id: CLIENTE_A,
        subcliente_id: null,
        proyecto_id: null,
        bloque_id: null,
        presupuesto_id: PRESUPUESTO_A,
        horas_imputadas: 1.5,
        horas_reales: 2,
      },
      {
        alias: "TEC-0001",
        tarea_id: b.id,
        tarea_titulo: "Tarea sintética 2",
        cliente_nombre: null,
        subcliente_nombre: null,
        proyecto_nombre: null,
        bloque_nombre: null,
        presupuesto_numero: null,
        contenido_sospechoso: false,
        cliente_id: CLIENTE_B,
        subcliente_id: null,
        proyecto_id: null,
        bloque_id: null,
        presupuesto_id: null,
        horas_imputadas: 1.5,
        horas_reales: 2,
      },
    ]);
    expect(s.total_horas_imputadas).toBe(3);
    expect(s.total_horas_reales).toBe(4);
    expect(texto(r)).toContain("TEC-0001");
    expect(texto(r)).toContain("3 h imputadas");
  });

  it("filtra por cliente y por presupuesto", async () => {
    const { m, a } = await escenario();
    const porCliente = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", {
      ...SEMANA,
      cliente_id: CLIENTE_A,
    });
    const porPresupuesto = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", {
      ...SEMANA,
      presupuesto_id: PRESUPUESTO_A,
    });
    for (const r of [porCliente, porPresupuesto]) {
      const s = salida(r);
      if (s.tipo !== "detalle") throw new Error("se esperaba detalle");
      expect(s.filas.map((f) => f.tarea_id)).toEqual([a.id]);
    }
  });

  it("la entrada es estricta: rechaza propietario, alias y campos desconocidos", async () => {
    const { m } = await escenario();
    for (const extra of [
      { tecnico_id: OTRO_ID },
      { alias: "TEC-0002" },
      { propietario: OTRO_ID },
    ]) {
      const r = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", {
        ...SEMANA,
        ...extra,
      });
      expect(r.isError).toBe(true);
    }
  });

  it("rechaza fechas con formato no válido, ids que no son UUID y motivos vacíos o de más de 500 caracteres", async () => {
    const { m } = await escenario();
    const casos: Record<string, unknown>[] = [
      { desde: "08/06/2026", hasta: "2026-06-14" },
      { desde: "2026-02-31", hasta: "2026-06-14" },
      { ...SEMANA, cliente_id: "no-es-uuid" },
      { ...SEMANA, motivo: "   " },
      { ...SEMANA, motivo: "x".repeat(501) },
    ];
    for (const entrada of casos) {
      const r = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", entrada);
      expect(r.isError).toBe(true);
    }
  });

  it("un intervalo al revés lo rechaza el servicio con entrada_invalida", async () => {
    const { m } = await escenario();
    const r = await llamar(servidorDeHoras(m, "tecnico"), "consultar_horas", {
      desde: "2026-06-14",
      hasta: "2026-06-08",
    });
    expect(codigoDe(r)).toBe("entrada_invalida");
  });

  it("un token sin rol conocido recibe no_autorizado", async () => {
    const { m } = await escenario();
    const r = await llamar(servidorDeHoras(m, null), "consultar_horas", SEMANA);
    expect(codigoDe(r)).toBe("no_autorizado");
  });
});

describe("consultar_horas: administración y dirección", () => {
  it("administración ve las horas de todos con alias", async () => {
    const { m } = await escenario();
    const r = await llamar(servidorDeHoras(m, "administracion"), "consultar_horas", SEMANA);
    const s = salida(r);
    if (s.tipo !== "detalle") throw new Error("se esperaba detalle");
    expect(new Set(s.filas.map((f) => f.alias))).toEqual(new Set(["TEC-0001", "TEC-0002"]));
  });

  it("dirección sin motivo recibe un resumen sin técnicos", async () => {
    const { m } = await escenario();
    const r = await llamar(servidorDeHoras(m, "direccion"), "consultar_horas", SEMANA);
    const s = salida(r);
    expect(s.tipo).toBe("resumen");
    expect(JSON.stringify(r)).not.toContain("TEC-");
    expect(m.auditChanges.events()).toEqual([]);
  });

  it("dirección con motivo recibe el detalle con alias y la consulta queda auditada con el motivo", async () => {
    const { m } = await escenario();
    const r = await llamar(servidorDeHoras(m, "direccion"), "consultar_horas", {
      ...SEMANA,
      motivo: "Revisión de cargas del mes",
    });
    const s = salida(r);
    if (s.tipo !== "detalle") throw new Error("se esperaba detalle");
    expect(s.filas.length).toBeGreaterThan(0);
    expect(m.auditChanges.events().map((e) => [e.action, e.reason])).toEqual([
      ["consultar_detalle", "Revisión de cargas del mes"],
    ]);
  });
});
