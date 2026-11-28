// Parte 12 (S4 mi_equipo, S6.11, S7, D14): `mi_equipo` (Modelo y App, abre el widget «Mi equipo», solo lectura).
// Totales de la semana del equipo, horas por alias y por cliente, horas sin presupuesto y avisos de más de 10 h.
// El servicio de horas deniega a técnicos y a Dirección. Datos sintéticos y repositorios en memoria.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { MiEquipoSalida } from "../../src/mcp/hours-contracts.ts";
import {
  CLIENTE_A,
  codigoDe,
  en,
  herramientasListadas,
  llamar,
  mundoDeHoras,
  OTRO_ID,
  PRESUPUESTO_A,
  RESPONSABLE_ID,
  servidorDeHoras,
  TECNICO_ID,
  texto,
} from "./hours-harness.ts";

const salida = (r: { structuredContent?: unknown }): MiEquipoSalida =>
  r.structuredContent as MiEquipoSalida;

async function escenario() {
  const m = mundoDeHoras();
  m.tecnico(TECNICO_ID, "TEC-0001");
  m.tecnico(OTRO_ID, "TEC-0002");
  for (const technicianId of [TECNICO_ID, OTRO_ID]) {
    await m.team.assign({
      id: randomUUID(),
      technicianId,
      managerId: RESPONSABLE_ID,
      validFrom: "2026-01-01",
      createdBy: randomUUID(),
    });
  }
  const conPresupuesto = await m.tarea(1, TECNICO_ID, {
    clientId: CLIENTE_A,
    budgetId: PRESUPUESTO_A,
  });
  const sinPresupuesto = await m.tarea(2, OTRO_ID, { clientId: CLIENTE_A });
  const larga = await m.tarea(3, OTRO_ID);
  await m.sesion(conPresupuesto, en(9, 7), en(9, 9));
  await m.sesion(sinPresupuesto, en(10, 7), en(10, 8));
  await m.sesion(larga, en(10, 23), null); // 13 h abierta
  return { m, larga };
}

describe("mi_equipo: semana del equipo", () => {
  it("por defecto usa el lunes de la semana actual de Madrid y devuelve totales, alias, clientes, sin presupuesto y avisos", async () => {
    const { m, larga } = await escenario();

    const r = await llamar(
      servidorDeHoras(m, "responsable", { subject: RESPONSABLE_ID }),
      "mi_equipo",
      {},
    );

    expect(r.isError).not.toBe(true);
    expect(salida(r)).toEqual({
      desde: "2026-06-08",
      hasta: "2026-06-14",
      total_horas_imputadas: 16,
      por_alias: [
        { alias: "TEC-0001", horas_imputadas: 2 },
        { alias: "TEC-0002", horas_imputadas: 14 },
      ],
      por_cliente: [
        { cliente_id: CLIENTE_A, cliente_nombre: null, horas_imputadas: 3 },
        { cliente_id: null, cliente_nombre: null, horas_imputadas: 13 },
      ],
      horas_sin_presupuesto: 14,
      avisos_mas_de_10h: [
        {
          alias: "TEC-0002",
          tarea_id: larga.id,
          tarea_titulo: larga.title,
          contenido_sospechoso: false,
          horas_abierta: 13,
        },
      ],
    });
    expect(texto(r)).toContain("Solo lectura");
    expect(texto(r)).toContain("TEC-0002");
  });

  it("acepta un lunes explícito y rechaza un día que no es lunes", async () => {
    const { m } = await escenario();
    const server = servidorDeHoras(m, "responsable", { subject: RESPONSABLE_ID });
    const otra = await llamar(server, "mi_equipo", { lunes: "2026-06-01" });
    expect(salida(otra).desde).toBe("2026-06-01");
    expect(salida(otra).total_horas_imputadas).toBe(0);
    const mal = await llamar(server, "mi_equipo", { lunes: "2026-06-09" });
    expect(codigoDe(mal)).toBe("entrada_invalida");
  });

  it("el lunes por defecto es el de Madrid: domingo a las 23:30 UTC ya es lunes", async () => {
    const { m } = await escenario();
    m.reloj.ahora = en(14, 23, 30); // domingo 14 UTC = lunes 15 01:30 en Madrid
    const r = await llamar(
      servidorDeHoras(m, "responsable", { subject: RESPONSABLE_ID }),
      "mi_equipo",
      {},
    );
    expect(salida(r).desde).toBe("2026-06-15");
  });

  it("no admite propietario ni otros campos de entrada", async () => {
    const { m } = await escenario();
    const r = await llamar(
      servidorDeHoras(m, "responsable", { subject: RESPONSABLE_ID }),
      "mi_equipo",
      {
        tecnico_id: TECNICO_ID,
      },
    );
    expect(r.isError).toBe(true);
  });

  it.each(["tecnico", "direccion", null] as const)(
    "el rol %s recibe no_autorizado",
    async (rol) => {
      const { m } = await escenario();
      const r = await llamar(servidorDeHoras(m, rol, { subject: RESPONSABLE_ID }), "mi_equipo", {});
      expect(codigoDe(r)).toBe("no_autorizado");
    },
  );

  it("es de solo lectura: la herramienta lo declara y no hay herramientas de escritura en este módulo", async () => {
    const { m } = await escenario();
    const tools = await herramientasListadas(servidorDeHoras(m, "responsable"));
    const equipo = tools.find((t) => t.name === "mi_equipo");
    expect(equipo?.annotations?.readOnlyHint).toBe(true);
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });
});
