// Parte 13 (T6; S5, S6.4, S6.7 sustituida, S7): pruebas de abuso de las herramientas del informe. Con la
// opción A (descarga desde el widget) no hay enlace firmado: lo equivalente es que CADA llamada vuelve a
// autorizar (identidad, scope y rol vigentes), que la entrada es estricta y que no existe ninguna ruta HTTP
// nueva. Datos SINTÉTICOS.
import { describe, expect, it } from "vitest";
import { conToken } from "../auth/protected-server.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import {
  archivoDe,
  en,
  llamarInforme,
  mundoDeInforme,
  type Quien,
  servidorDeInforme,
} from "./report-harness.ts";

const codigoDe = (r: { structuredContent?: unknown }): unknown =>
  (r.structuredContent as { codigo?: unknown } | undefined)?.codigo;

describe("entrada estricta", () => {
  it.each(["generar_informe", "descargar_informe"])(
    "%s rechaza campos desconocidos, tecnico_id, propietario y alias mal formados",
    async (herramienta) => {
      const m = mundoDeInforme();
      const tec = m.tecnico("TEC-0001");
      const { server } = servidorDeInforme(m, tec);
      const malas: Record<string, unknown>[] = [
        { mes: "2026-06", campo_inventado: 1 },
        { mes: "2026-06", tecnico_id: tec.id },
        { mes: "2026-06", propietario: tec.id },
        { mes: "2026-06", tecnico: "TEC-1" },
        { mes: "2026-06", tecnico: "Ana Prueba" },
        { mes: "2026-13" },
        { mes: "junio" },
        { mes: "2026-06", cliente_id: "no-es-uuid" },
        { mes: "2026-06", motivo: "" },
        {},
      ];
      for (const args of malas) {
        const r = await llamarInforme(server, herramienta, args);
        expect(r.isError, JSON.stringify(args)).toBe(true);
        expect(JSON.stringify(r)).not.toContain("/descargas/");
      }
      expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
    },
  );
});

describe("autorización vigente en cada llamada (equivalente de la prueba 7, opción A)", () => {
  it("otra identidad solo obtiene lo suyo: no se reutiliza nada de la llamada anterior", async () => {
    // Los técnicos no piden informes (cierre de la Parte 13): las dos identidades son responsables de equipos distintos.
    const m = mundoDeInforme();
    const ana = m.tecnico("TEC-0001");
    const luis = m.tecnico("TEC-0002");
    await m.sesion(await m.tarea(ana.id), en(6, 9, 7), en(6, 9, 10));
    await m.sesion(await m.tarea(luis.id), en(6, 9, 7), en(6, 9, 8));
    const jefeDeAna = m.actor("responsable");
    const jefeDeLuis = m.actor("responsable");
    for (const [technicianId, managerId] of [
      [ana.id, jefeDeAna.id],
      [luis.id, jefeDeLuis.id],
    ] as const) {
      await m.team.assign({
        id: crypto.randomUUID(),
        technicianId,
        managerId,
        validFrom: "2026-01-01",
        createdBy: crypto.randomUUID(),
      });
    }
    let actual: Quien = jefeDeAna;
    const { server } = servidorDeInforme(m, () => actual);

    const deAna = await llamarInforme(server, "descargar_informe", {
      mes: "2026-06",
      ambito: "equipo",
    });
    actual = jefeDeLuis;
    const deLuis = await llamarInforme(server, "descargar_informe", {
      mes: "2026-06",
      ambito: "equipo",
    });

    const archivoDeAna = await archivoDe(server, deAna, jefeDeAna);
    const archivoDeLuis = await archivoDe(server, deLuis, jefeDeLuis);
    expect(archivoDeAna.equals(archivoDeLuis)).toBe(false);
    const luisPide = await llamarInforme(server, "descargar_informe", {
      mes: "2026-06",
      ambito: "equipo",
      tecnico: "TEC-0001",
    });
    expect(codigoDe(luisPide)).toBe("no_autorizado");
    expect(JSON.stringify(luisPide)).not.toContain("/descargas/");
  });

  it("un rol revocado entre dos llamadas deja de obtener el informe", async () => {
    const m = mundoDeInforme();
    const admin = m.actor("administracion");
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    let actual: Quien = admin;
    const { server } = servidorDeInforme(m, () => actual);

    const antes = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    actual = { id: admin.id, role: null };
    const despues = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    // Y degradado a técnico: ya no puede pedir el global.
    actual = { id: admin.id, role: "tecnico" };
    const global = await llamarInforme(server, "descargar_informe", {
      mes: "2026-06",
      ambito: "equipo",
    });

    expect(antes.isError).not.toBe(true);
    expect(codigoDe(despues)).toBe("no_autorizado");
    expect(JSON.stringify(despues)).not.toContain("/descargas/");
    expect(codigoDe(global)).toBe("no_autorizado");
  });

  it.each(["generar_informe", "descargar_informe"])(
    "%s con un token sin el scope de lectura se rechaza antes de ejecutarse",
    async (herramienta) => {
      const m = mundoDeInforme();
      const tec = m.tecnico("TEC-0001");
      await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
      const { server } = servidorDeInforme(m, tec);

      const respuesta = await callModern(
        server,
        "tools/call",
        { name: herramienta, arguments: { mes: "2026-06" } },
        herramienta,
        conToken("tareas:escribir"),
      );

      expect(JSON.stringify(respuesta.message)).toContain("insufficient_scope");
      expect(JSON.stringify(respuesta.message)).not.toContain("UEsD");
      expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
    },
  );

  it("el archivo no se guarda: dos descargas generan dos libros y nada queda en el servidor", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));
    const primera = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    const segunda = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    // Pedir el enlace no genera ni audita nada: el archivo se genera, y se audita, al abrir CADA enlace.
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toHaveLength(0);
    expect((await archivoDe(server, primera)).length).toBeGreaterThan(0);
    expect((await archivoDe(server, segunda)).length).toBeGreaterThan(0);
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toHaveLength(2);
  });
});
