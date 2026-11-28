// Parte 13 (T6; S1, S3, S6.2, S6.4, S6.6, S6.8): `generar_informe` (Modelo y App, abre el widget «Informe
// mensual»). Al modelo solo le llegan la confirmación y los totales. Datos SINTÉTICOS y repositorios en memoria.
import { describe, expect, it } from "vitest";
import type { GenerarInformeSalida } from "../../src/mcp/report-contracts.ts";
import { herramientasListadas } from "./hours-harness.ts";
import {
  archivoDe,
  en,
  hojasDe,
  llamarInforme,
  mundoDeInforme,
  servidorDeInforme,
  texto,
} from "./report-harness.ts";

const salida = (r: { structuredContent?: unknown }): GenerarInformeSalida =>
  r.structuredContent as GenerarInformeSalida;
const codigoDe = (r: { structuredContent?: unknown }): unknown =>
  (r.structuredContent as { codigo?: unknown } | undefined)?.codigo;

describe("generar_informe: lo que recibe el modelo", () => {
  it("devuelve solo confirmación y totales, con un texto corto, sin filas ni nombres (pruebas 1 y 8)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana Prueba");
    const cliente = await m.catalogo.cliente("Cliente Reservado");
    await m.sesion(
      await m.tarea(tec.id, { title: "Título confidencial", clientId: cliente }),
      en(6, 9, 7),
      en(6, 9, 9),
    );
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });

    expect(r.isError).not.toBe(true);
    expect(salida(r)).toEqual({
      mes: "2026-06",
      ambito: "global",
      detalle: true,
      sesiones: 1,
      total_horas_imputadas: 2,
      total_horas_reales: 2,
      horas_sin_presupuesto: 2,
    });
    expect(texto(r)).toBe(
      "Informe de 2026-06 preparado: 1 sesiones, 2 h imputadas (2 h reales), 2 h sin presupuesto.",
    );
    const todo = JSON.stringify(r);
    for (const prohibido of [
      "TEC-0001",
      "Ana Prueba",
      "Cliente Reservado",
      "Título confidencial",
    ]) {
      expect(todo).not.toContain(prohibido);
    }
    expect(JSON.stringify(r)).not.toContain("archivo_base64");
  });

  it("la herramienta está enlazada con la vista informe-mensual y visible para el modelo", async () => {
    const { server } = servidorDeInforme(mundoDeInforme(), mundoDeInforme().actor("tecnico"));
    const herramienta = (await herramientasListadas(server)).find(
      (h) => h.name === "generar_informe",
    ) as { _meta?: { ui?: { resourceUri?: string; visibility?: string[] } } } | undefined;
    expect(herramienta?._meta?.ui?.resourceUri).toBe("ui://views/informe-mensual.html");
    expect(herramienta?._meta?.ui?.visibility ?? ["model", "app"]).toContain("model");
  });

  it("los totales coinciden con los de consultar_horas para el mismo alcance (prueba 2)", async () => {
    const m = mundoDeInforme();
    const a = m.tecnico("TEC-0001");
    const b = m.tecnico("TEC-0002");
    await m.sesion(await m.tarea(a.id), en(6, 9, 7), en(6, 9, 9, 20));
    await m.sesion(await m.tarea(b.id), en(6, 10, 7), en(6, 10, 8, 40));
    await m.sesion(await m.tarea(b.id), en(6, 11, 7), en(6, 11, 7, 20));
    const admin = m.actor("administracion");
    const { server } = servidorDeInforme(m, admin);

    const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });
    const horas = await m.hoursService.query(admin, { from: "2026-06-01", to: "2026-06-30" });

    expect(horas.kind).toBe("detail");
    expect(salida(r).total_horas_imputadas).toBe(horas.totalImputedHours);
    expect(salida(r).sesiones).toBe(3);
  });

  it("los totales de la salida son los del Resumen del archivo que baja la misma petición (prueba 2)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    const cliente = await m.catalogo.cliente("Taller Norte");
    const presupuesto = await m.catalogo.presupuesto("P-001", cliente);
    await m.sesion(
      await m.tarea(tec.id, { clientId: cliente, budgetId: presupuesto }),
      en(6, 9, 7),
      en(6, 9, 9, 20),
    );
    await m.sesion(await m.tarea(tec.id, { clientId: cliente }), en(6, 10, 7), en(6, 10, 8, 40));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const generada = salida(await llamarInforme(server, "generar_informe", { mes: "2026-06" }));
    const hojas = await hojasDe(
      await archivoDe(server, await llamarInforme(server, "descargar_informe", { mes: "2026-06" })),
    );
    const resumen = hojas.get("Resumen") ?? [];
    const total = (concepto: string) =>
      resumen.find((f) => f[0] === "Totales" && f[1] === concepto);

    expect(total("Horas imputadas")?.[2]).toBe(generada.total_horas_imputadas);
    expect(total("Horas reales")?.[2]).toBe(generada.total_horas_reales);
    expect(total("Horas sin presupuesto")?.[2]).toBe(generada.horas_sin_presupuesto);
  });

  it("sesiones solapadas: la duración real y las horas imputadas son distintas (prueba 3)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    // Dos sesiones simultáneas de 2 h: 4 h reales, 2 h imputadas (el tiempo se reparte).
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const r = salida(await llamarInforme(server, "generar_informe", { mes: "2026-06" }));

    expect(r.total_horas_reales).toBe(4);
    expect(r.total_horas_imputadas).toBe(2);
  });
});

describe("generar_informe: alcance por rol a través de la herramienta (prueba 4)", () => {
  it("un técnico que pide el ámbito del equipo o el de otro técnico recibe no_autorizado", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    m.tecnico("TEC-0002");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 8));
    const { server } = servidorDeInforme(m, tec);

    const equipo = await llamarInforme(server, "generar_informe", {
      mes: "2026-06",
      ambito: "equipo",
    });
    const ajeno = await llamarInforme(server, "generar_informe", {
      mes: "2026-06",
      tecnico: "TEC-0002",
    });
    const inventado = await llamarInforme(server, "generar_informe", {
      mes: "2026-06",
      tecnico: "TEC-9999",
    });

    expect([codigoDe(equipo), codigoDe(ajeno), codigoDe(inventado)]).toEqual([
      "no_autorizado",
      "no_autorizado",
      "no_autorizado",
    ]);
    expect(ajeno.content).toEqual(inventado.content);
  });

  it("un técnico no obtiene ni lo suyo aunque tenga horas ese mes (los técnicos no piden el informe)", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    const otro = m.tecnico("TEC-0002");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 8));
    await m.sesion(await m.tarea(otro.id), en(6, 9, 7), en(6, 9, 10));
    const { server } = servidorDeInforme(m, tec);
    const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });
    expect(r.isError).toBe(true);
    expect(codigoDe(r)).toBe("no_autorizado");
    expect(JSON.stringify(r)).not.toContain("total_horas");
  });

  it("un responsable con ámbito equipo solo cuenta a su equipo desde la fecha a su cargo", async () => {
    const m = mundoDeInforme();
    const jefe = m.actor("responsable");
    const dentro = m.tecnico("TEC-0001");
    const fuera = m.tecnico("TEC-0002");
    await m.team.assign({
      id: crypto.randomUUID(),
      technicianId: dentro.id,
      managerId: jefe.id,
      validFrom: "2026-06-10",
      createdBy: crypto.randomUUID(),
    });
    await m.sesion(await m.tarea(dentro.id), en(6, 9, 7), en(6, 9, 8)); // antes de estar a su cargo
    await m.sesion(await m.tarea(dentro.id), en(6, 11, 7), en(6, 11, 9)); // a su cargo: 2 h
    await m.sesion(await m.tarea(fuera.id), en(6, 11, 7), en(6, 11, 9)); // nunca a su cargo
    const { server } = servidorDeInforme(m, jefe);

    const equipo = salida(
      await llamarInforme(server, "generar_informe", { mes: "2026-06", ambito: "equipo" }),
    );
    const propio = salida(await llamarInforme(server, "generar_informe", { mes: "2026-06" }));

    expect(equipo.ambito).toBe("equipo");
    expect(equipo.total_horas_imputadas).toBe(2);
    expect(propio.ambito).toBe("propio");
    expect(propio.total_horas_imputadas).toBe(0);
  });

  it("administración ve el global y puede filtrar por alias, cliente y bloque", async () => {
    const m = mundoDeInforme();
    const a = m.tecnico("TEC-0001");
    const b = m.tecnico("TEC-0002");
    const norte = await m.catalogo.cliente("Taller Norte");
    const bloque = await m.catalogo.bloque("Taller", "Soldadura");
    await m.sesion(
      await m.tarea(a.id, { clientId: norte, blockId: bloque }),
      en(6, 9, 7),
      en(6, 9, 8),
    );
    await m.sesion(await m.tarea(b.id), en(6, 9, 7), en(6, 9, 10));
    const { server } = servidorDeInforme(m, m.actor("administracion"));

    const todo = salida(await llamarInforme(server, "generar_informe", { mes: "2026-06" }));
    const porAlias = salida(
      await llamarInforme(server, "generar_informe", { mes: "2026-06", tecnico: "TEC-0002" }),
    );
    const porCliente = salida(
      await llamarInforme(server, "generar_informe", { mes: "2026-06", cliente_id: norte }),
    );
    const porBloque = salida(
      await llamarInforme(server, "generar_informe", { mes: "2026-06", bloque_id: bloque }),
    );

    expect(todo).toMatchObject({ ambito: "global", total_horas_imputadas: 4 });
    expect(porAlias.total_horas_imputadas).toBe(3);
    expect(porCliente.total_horas_imputadas).toBe(1);
    expect(porBloque.total_horas_imputadas).toBe(1);
  });

  it("dirección sin motivo recibe solo el resumen; con motivo, el detalle, y la consulta queda auditada", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, m.actor("direccion"));

    const sin = salida(await llamarInforme(server, "generar_informe", { mes: "2026-06" }));
    const con = salida(
      await llamarInforme(server, "generar_informe", {
        mes: "2026-06",
        motivo: "Revisión trimestral",
      }),
    );

    expect(sin).toMatchObject({ ambito: "resumen", detalle: false, total_horas_imputadas: 2 });
    expect(con).toMatchObject({ ambito: "global", detalle: true });
    const motivos = m.auditChanges
      .events()
      .filter((e) => e.action === "consultar_detalle" && e.reason === "Revisión trimestral");
    expect(motivos).toHaveLength(1);
  });

  it.each(["generar_informe", "descargar_informe"])(
    "dirección sin motivo no puede filtrar por técnico en %s (ni obtener el total de uno)",
    async (herramienta) => {
      const m = mundoDeInforme();
      const tec = m.tecnico("TEC-0001");
      await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
      const { server } = servidorDeInforme(m, m.actor("direccion"));

      const existente = await llamarInforme(server, herramienta, {
        mes: "2026-06",
        tecnico: "TEC-0001",
      });
      const inexistente = await llamarInforme(server, herramienta, {
        mes: "2026-06",
        tecnico: "TEC-9999",
      });

      // Verificación independiente (B1): antes devolvía el total de ese técnico. Ahora la respuesta es la misma
      // exista el alias o no, y no lleva ningún dato.
      expect(codigoDe(existente)).toBe("no_autorizado");
      expect(codigoDe(inexistente)).toBe("no_autorizado");
      expect(JSON.stringify(existente)).not.toContain("total_horas");
    },
  );

  it("un token sin rol conocido recibe no_autorizado", async () => {
    const m = mundoDeInforme();
    const { server } = servidorDeInforme(m, m.actor(null));
    const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });
    expect(codigoDe(r)).toBe("no_autorizado");
  });
});

describe("generar_informe: un mes cerrado genera siempre el mismo informe (prueba 6)", () => {
  it("aunque cambien los equipos después, el informe de junio no cambia", async () => {
    const m = mundoDeInforme();
    const jefe = m.actor("responsable");
    const tec = m.tecnico("TEC-0001");
    await m.team.assign({
      id: crypto.randomUUID(),
      technicianId: tec.id,
      managerId: jefe.id,
      validFrom: "2026-06-01",
      createdBy: crypto.randomUUID(),
    });
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server } = servidorDeInforme(m, jefe);
    const peticion = { mes: "2026-06", ambito: "equipo" };

    const antes = await llamarInforme(server, "generar_informe", peticion);
    // En julio llega otro técnico al equipo y otro responsable se lleva al primero.
    const nuevo = m.tecnico("TEC-0002");
    await m.team.assign({
      id: crypto.randomUUID(),
      technicianId: nuevo.id,
      managerId: jefe.id,
      validFrom: "2026-07-01",
      createdBy: crypto.randomUUID(),
    });
    await m.sesion(await m.tarea(nuevo.id), en(6, 9, 7), en(6, 9, 10)); // sesión de junio, técnico no asignado entonces
    const despues = await llamarInforme(server, "generar_informe", peticion);

    expect(salida(despues)).toEqual(salida(antes));
    expect(salida(antes).total_horas_imputadas).toBe(2);
  });
});

describe("generar_informe: auditoría de cada generación (prueba 8)", () => {
  it("deja una entrada con actor, mes, ámbito, filtros y totales, sin filas ni nombres", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001", "Ana Prueba");
    await m.sesion(
      await m.tarea(tec.id, { title: "Título confidencial" }),
      en(6, 9, 7),
      en(6, 9, 9),
    );
    const admin = m.actor("administracion");
    const { server } = servidorDeInforme(m, admin);

    await llamarInforme(server, "generar_informe", { mes: "2026-06" });

    const entradas = m.auditChanges.events().filter((e) => e.resourceType === "consulta");
    expect(entradas).toHaveLength(1);
    expect(entradas[0]).toMatchObject({
      actor: admin.id,
      action: "consultar_detalle",
      resourceType: "consulta",
      resource: "informe:2026-06",
      before: null,
      reason: "Informe mensual: generar",
      after: {
        operacion: "generar",
        mes: "2026-06",
        ambito: "global",
        detalle: true,
        filtro_tecnico: null,
        filtro_cliente: null,
        filtro_bloque: null,
        sesiones: 1,
        horas_imputadas: 2,
      },
    });
    const crudo = JSON.stringify(entradas);
    for (const prohibido of ["Ana Prueba", "Título confidencial", "TEC-0001"]) {
      expect(crudo).not.toContain(prohibido);
    }
  });

  it("si la auditoría falla, la herramienta falla con un error genérico y no devuelve totales", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const fallida = { record: () => Promise.reject(new Error("fallo con detalle interno")) };
    const registros: Record<string, unknown>[] = [];
    const { server } = servidorDeInforme(m, m.actor("administracion"), {
      auditChanges: fallida,
      internalLog: (entrada) => registros.push(entrada),
    });

    const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });

    expect(r.isError).toBe(true);
    expect(codigoDe(r)).toBe("error_interno");
    expect(JSON.stringify(r)).not.toContain("detalle interno");
    expect(JSON.stringify(r)).not.toContain("total_horas");
  });

  it("un informe rechazado por la política no deja entrada de generación", async () => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    const { server } = servidorDeInforme(m, tec);
    await llamarInforme(server, "generar_informe", { mes: "2026-06", ambito: "equipo" });
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
  });
});

// Decisión de la persona responsable (cierre de la Parte 13, sustituye a «pedir su informe» del técnico del plan V5):
// los técnicos no pueden pedir el informe en absoluto, ni generarlo ni descargarlo. Lo decide la función de
// autorización (acción «informe») desde el servicio de informes, no la interfaz.
describe("el técnico no puede pedir el informe", () => {
  it.each([
    ["generar_informe", { mes: "2026-06" }],
    ["generar_informe", { mes: "2026-06", ambito: "propio" }],
    ["descargar_informe", { mes: "2026-06" }],
  ] as const)("%s %j responde no autorizado y no deja rastro", async (herramienta, args) => {
    const m = mundoDeInforme();
    const tec = m.tecnico("TEC-0001");
    await m.sesion(await m.tarea(tec.id), en(6, 9, 7), en(6, 9, 9));
    const { server, audit } = servidorDeInforme(m, tec);

    const r = await llamarInforme(server, herramienta, args);

    expect(r.isError).toBe(true);
    expect(codigoDe(r)).toBe("no_autorizado");
    expect(JSON.stringify(r)).not.toContain("archivo_base64");
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
    expect(audit.events()).toEqual([]);
  });

  it.each(["responsable", "administracion", "direccion"] as const)(
    "control positivo: %s sí puede generar su informe",
    async (rol) => {
      const m = mundoDeInforme();
      const { server } = servidorDeInforme(m, m.actor(rol));

      const r = await llamarInforme(server, "generar_informe", { mes: "2026-06" });

      expect(r.isError).not.toBe(true);
    },
  );
});
