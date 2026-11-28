// Parte 13 (T6; S1, S2, S5, S6.1, S6.5, S6.8, S6.9, S7): `descargar_informe` (solo App). Construye el mismo
// modelo que `generar_informe`, lo escribe como .xlsx EN MEMORIA y entrega el archivo en base64 solo en
// `_meta`. Se lee el archivo generado con `read-excel-file` y se inspecciona su XML. Datos SINTÉTICOS.
import { describe, expect, it } from "vitest";
import type { DescargarInformeSalida } from "../../src/mcp/report-contracts.ts";
import { herramientasListadas } from "./hours-harness.ts";
import {
  archivoDe,
  en,
  hojasDe,
  llamarInforme,
  mundoDeInforme,
  servidorDeInforme,
} from "./report-harness.ts";
import { readXlsxParts, sheetParts } from "../xlsx/xlsx-inspect.ts";

const salida = (r: { structuredContent?: unknown }): DescargarInformeSalida =>
  r.structuredContent as DescargarInformeSalida;

describe("descargar_informe: solo App y archivo solo en _meta", () => {
  it("la herramienta se declara con visibility app y no se lista para el modelo", async () => {
    const m = mundoDeInforme();
    const { server } = servidorDeInforme(m, m.actor("tecnico"));
    const herramienta = (await herramientasListadas(server)).find(
      (h) => h.name === "descargar_informe",
    ) as { _meta?: { ui?: { visibility?: string[] } } } | undefined;
    expect(herramienta?._meta?.ui?.visibility).toEqual(["app"]);
  });

  it("devuelve el nombre y un enlace de un solo uso, sin archivo en ninguna parte de la respuesta", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const r = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    expect(r.isError).not.toBe(true);
    expect(r.content).toEqual([{ type: "text", text: "Enlace de descarga preparado." }]);
    expect(salida(r)).toEqual({
      nombre: "informe-2026-06.xlsx",
      enlace: expect.stringMatching(
        /^https:\/\/localhost\/descargas\/[A-Za-z0-9_-]{43}$/,
      ) as string,
      caduca_en_s: 60,
    });
    expect(JSON.stringify(r._meta ?? {})).not.toContain("archivo");
    expect(JSON.stringify(r)).not.toContain("archivo_base64");
    expect(JSON.stringify(r)).not.toContain("UEsD");
    const bytes = await archivoDe(server, r);
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
  });

  it("no genera el archivo ni deja auditoría al pedir el enlace: eso ocurre al abrirlo", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
  });

  it("cada petición da un enlace distinto", async () => {
    const m = mundoDeInforme();
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const uno = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    const dos = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    expect(salida(uno).enlace).not.toBe(salida(dos).enlace);
  });

  it("un técnico no recibe enlace: no puede pedir el informe", async () => {
    const m = mundoDeInforme();
    const { server } = servidorDeInforme(m, m.actor("tecnico"));

    const r = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    expect(r.isError).toBe(true);
    expect((r.structuredContent as { codigo?: unknown }).codigo).toBe("no_autorizado");
    expect(JSON.stringify(r)).not.toContain("/descargas/");
  });
});

describe("descargar_informe: hojas, columnas y contenido (pruebas 1, 3 y 9)", () => {
  it("tiene las hojas Registro y Resumen, las columnas esperadas y agrupa «Sin presupuesto»", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana P.");
    const cliente = await m.catalogo.cliente("Taller Norte");
    const presupuesto = await m.catalogo.presupuesto("P-001", cliente);
    await m.sesion(
      await m.tarea(tec.id, { clientId: cliente, budgetId: presupuesto }),
      en(6, 9, 7),
      en(6, 9, 9),
    );
    await m.sesion(await m.tarea(tec.id, { clientId: cliente }), en(6, 10, 7), en(6, 10, 8));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const hojas = await hojasDe(
      await archivoDe(server, await llamarInforme(server, "descargar_informe", { mes: "2026-06" })),
    );

    expect([...hojas.keys()]).toEqual(["Registro", "Resumen"]);
    const registro = hojas.get("Registro") ?? [];
    expect(registro[0]).toEqual([
      "Fecha",
      "Técnico",
      "Cliente",
      "Subcliente",
      "Proyecto",
      "Presupuesto",
      "Bloque",
      "Hora de inicio",
      "Hora de fin",
      "Día de fin",
      "Duración real (h)",
      "Horas imputadas (h)",
    ]);
    expect(registro.slice(1).map((f) => [f[0], f[2], f[5]])).toEqual([
      ["2026-06-09", "Taller Norte", "P-001"],
      ["2026-06-10", "Taller Norte", "Sin presupuesto"],
    ]);
    const presupuestos = (hojas.get("Resumen") ?? []).filter((f) => f[0] === "Presupuesto");
    expect(presupuestos.map((f) => f[1])).toEqual(["P-001", "Sin presupuesto"]);
  });

  it("sesiones solapadas: el Registro muestra duración real e imputada distintas (prueba 3)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const hojas = await hojasDe(
      await archivoDe(server, await llamarInforme(server, "descargar_informe", { mes: "2026-06" })),
    );

    const filas = (hojas.get("Registro") ?? []).slice(1);
    expect(filas.map((f) => [f[10], f[11]])).toEqual([
      [2, 1],
      [2, 1],
    ]);
  });

  it("muestra el nombre visible y el alias, y nunca el subject ni el tecnico_id (prueba 9)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana P.");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const bytes = await archivoDe(
      server,
      await llamarInforme(server, "descargar_informe", { mes: "2026-06" }),
    );

    const hojas = await hojasDe(bytes);
    expect((hojas.get("Registro") ?? [])[1]?.[1]).toBe("Ana P. (TEC-0001)");
    const xml = [...readXlsxParts(bytes).values()].join("\n");
    expect(xml).not.toContain(tec.id);
    expect(xml).not.toMatch(/sintetico-1/);
  });

  it("dirección sin motivo: el Registro va con la cabecera y sin filas, y el Resumen lo explica", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana P.");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("direccion"));

    const bytes = await archivoDe(
      server,
      await llamarInforme(server, "descargar_informe", { mes: "2026-06" }),
    );
    const hojas = await hojasDe(bytes);

    expect(hojas.get("Registro")).toHaveLength(1);
    expect((hojas.get("Resumen") ?? []).some((f) => f[0] === "Nota")).toBe(true);
    const xml = [...readXlsxParts(bytes).values()].join("\n");
    expect(xml).not.toContain("TEC-0001");
    expect(xml).not.toContain("Ana P.");
  });
});

describe("descargar_informe: inyección de fórmulas (prueba 5)", () => {
  const HOSTILES = ["=1+1", "+SUM(1)", "-2+3", "@SUM(1)", "\t=1", "\r=1"];

  it("títulos, nombres de catálogo, nombre visible y alias llegan como texto, sin celdas de fórmula", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", '=HYPERLINK("http://x","y")');
    const cliente = await m.catalogo.cliente(HOSTILES[0] ?? "");
    const subcliente = await m.catalogo.subcliente(cliente, HOSTILES[1] ?? "");
    const proyecto = await m.catalogo.proyecto(HOSTILES[2] ?? "");
    const bloque = await m.catalogo.bloque(HOSTILES[3] ?? "", HOSTILES[4] ?? "");
    const presupuesto = await m.catalogo.presupuesto(HOSTILES[5] ?? "P-1", cliente);
    await m.sesion(
      await m.tarea(tec.id, {
        title: "=cmd|' /C calc'!A0",
        clientId: cliente,
        subclientId: subcliente,
        projectId: proyecto,
        blockId: bloque,
        budgetId: presupuesto,
      }),
      en(6, 9, 7),
      en(6, 9, 9),
    );
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const bytes = await archivoDe(
      server,
      await llamarInforme(server, "descargar_informe", { mes: "2026-06" }),
    );

    const partes = readXlsxParts(bytes);
    for (const hoja of sheetParts(partes)) expect(hoja).not.toMatch(/<f[ >/]/u);
    const hojas = await hojasDe(bytes);
    const registro = (hojas.get("Registro") ?? [])[1] ?? [];
    for (const celda of registro.slice(1, 7)) {
      if (typeof celda === "string" && celda !== "") expect(celda).not.toMatch(/^[=+\-@\t\r]/u);
    }
    // El nombre visible hostil queda como texto con la comilla delante.
    expect(String(registro[1])).toMatch(/^'=HYPERLINK/u);
  });
});

describe("descargar_informe: límites", () => {
  it("un modelo con más filas de las que admite el libro se rechaza con un mensaje claro y sin archivo", async () => {
    const m = mundoDeInforme();
    m.tecnico("TEC-0001");
    const base = await m.reportService.buildMonthlyReport(m.actor("administracion"), {
      month: "2026-06",
    });
    const enorme = {
      ...base,
      record: Array.from({ length: 50_001 }, () => ({
        date: "2026-06-09",
        alias: "TEC-0001",
        displayName: null,
        technician: "TEC-0001",
        client: "",
        subclient: "",
        project: "",
        budget: "Sin presupuesto",
        block: "",
        startTime: "09:00",
        endTime: "10:00",
        endDay: "2026-06-09",
        crossesMidnight: false,
        open: false,
        realHours: 1,
        imputedHours: 1,
      })),
    };
    const { server } = servidorDeInforme(m, m.actor("administracion"), {
      reportService: { buildMonthlyReport: () => Promise.resolve(enorme) },
    });

    const r = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    // Pedir el enlace funciona; el límite se aplica al abrirlo, donde no se entrega archivo.
    expect(r.isError).not.toBe(true);
    await expect(archivoDe(server, r)).rejects.toMatchObject({
      code: "entrada_invalida",
      message: expect.stringContaining("demasiadas filas") as string,
    });
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
  });
});

describe("descargar_informe: auditoría de cada descarga (prueba 8)", () => {
  it("cada descarga deja su entrada, distinta de la de generar, sin filas ni nombres", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana P.");
    await m.sesion(
      await m.tarea(tec.id, { title: "Título confidencial" }),
      en(6, 9, 7),
      en(6, 9, 9),
    );
    const admin = m.actor("administracion");
    const { server } = servidorDeInforme(m, admin);

    await llamarInforme(server, "generar_informe", { mes: "2026-06" });
    const uno = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    const dos = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });
    // La descarga se audita al ABRIR cada enlace, no al pedirlo.
    await archivoDe(server, uno);
    await archivoDe(server, dos);

    const entradas = m.auditChanges.events().filter((e) => e.resourceType === "consulta");
    expect(entradas.map((e) => e.after?.["operacion"])).toEqual([
      "generar",
      "descargar",
      "descargar",
    ]);
    expect(entradas[1]).toMatchObject({
      actor: admin.id,
      action: "consultar_detalle",
      reason: "Informe mensual: descargar",
      after: { mes: "2026-06", ambito: "global", sesiones: 1, horas_imputadas: 2 },
    });
    const crudo = JSON.stringify(entradas);
    for (const prohibido of ["Ana P.", "Título confidencial", "TEC-0001"]) {
      expect(crudo).not.toContain(prohibido);
    }
  });

  it("si la auditoría falla, no se devuelve el archivo (sin rastro no hay datos)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"), {
      auditChanges: { record: () => Promise.reject(new Error("fallo interno")) },
      internalLog: () => undefined,
    });

    const r = await llamarInforme(server, "descargar_informe", { mes: "2026-06" });

    // El enlace se concede; al abrirlo, la auditoría falla y NO se entrega el archivo.
    expect(r.isError).not.toBe(true);
    await expect(archivoDe(server, r)).rejects.toThrow();
  });
});
