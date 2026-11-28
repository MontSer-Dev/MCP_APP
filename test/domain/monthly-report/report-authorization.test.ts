// Quién puede pedir el informe (cierre de la Parte 13): los técnicos no pueden pedirlo en absoluto (decisión de la
// persona responsable, que sustituye a «pedir su informe» del plan V5). Se prueba con la función de autorización REAL a
// través del servicio de informes del mundo de pruebas; responsable, Administración y Dirección siguen pudiendo.
import { describe, expect, it } from "vitest";
import { mundoDeInforme } from "../../mcp/report-harness.ts";

describe("el servicio de informes consulta la acción «informe»", () => {
  it("un técnico no puede pedir ningún informe, ni el suyo, ni con filtros", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");

    for (const request of [
      { month: "2026-06" },
      { month: "2026-06", technicianAlias: "TEC-0001" },
      { month: "2026-06", scope: "propio" as const },
    ]) {
      await expect(m.reportService.buildMonthlyReport(tec, request)).rejects.toMatchObject({
        code: "no_autorizado",
      });
    }
  });

  it("un token sin rol conocido tampoco", async () => {
    const m = mundoDeInforme();

    await expect(
      m.reportService.buildMonthlyReport(m.actor(null), { month: "2026-06" }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
  });

  it.each(["responsable", "administracion", "direccion"] as const)(
    "control positivo: %s sí puede pedir el informe",
    async (rol) => {
      const m = mundoDeInforme();

      const informe = await m.reportService.buildMonthlyReport(m.actor(rol), { month: "2026-06" });

      expect(informe.month).toBe("2026-06");
    },
  );
});
