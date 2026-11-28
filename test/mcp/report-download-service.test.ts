// Descarga del informe por enlace de un solo uso (cierre de la Parte 13). El servicio tiene dos pasos: `issue` (al
// pulsar «Descargar Excel»: comprueba el permiso y guarda un permiso de un minuto ligado a quien lo pidió, SIN generar
// ni guardar el archivo) y `deliver` (al abrir el enlace en el navegador, con el inicio de sesión ya hecho: gasta el
// permiso, comprueba que la persona es la misma, genera el .xlsx y deja la auditoría). Datos sintéticos y
// repositorios en memoria; el emisor de identidad se simula con el propio id interno como subject.
import { describe, expect, it } from "vitest";
import { createReportDownloads } from "../../src/mcp/report-download.ts";
import { createDownloadGrants } from "../../src/security/download-grants.ts";
import { en, hojasDe, mundoDeInforme, type Quien } from "./report-harness.ts";

const ISSUER = "https://localhost/auth/realms/mcp-app";
const NOW = Date.parse("2026-07-03T09:00:00.000Z");

function escenario(ahora: { valor: number } = { valor: NOW }) {
  const m = mundoDeInforme();
  const grants = createDownloadGrants<
    import("../../src/mcp/report-download.ts").ReportGrantPayload
  >({
    now: () => ahora.valor,
  });
  const descargas = createReportDownloads({
    grants,
    reportService: m.reportService,
    auditChanges: m.auditChanges,
    // En las pruebas el subject ES el id interno de la persona.
    resolveInternalId: (identidad) => Promise.resolve(identidad.subject),
    now: () => new Date(ahora.valor),
    ttlSeconds: 60,
  });
  const identidadDe = (quien: Quien) => ({ issuer: ISSUER, subject: quien.id });
  return { m, grants, descargas, identidadDe, ahora };
}

async function conDatos() {
  const e = escenario();
  const tec = e.m.tecnico("TEC-0001", "Ana P.");
  await e.m.sesion(
    await e.m.tarea(tec.id, { title: "Título confidencial" }),
    en(6, 9, 7),
    en(6, 9, 9),
  );
  return { ...e, admin: e.m.actor("administracion") };
}

describe("issue: pedir el enlace", () => {
  it("devuelve un código de 43 caracteres y el tiempo que dura, sin generar el archivo ni auditar", async () => {
    const { descargas, admin, m } = await conDatos();

    const permiso = await descargas.issue(admin, { mes: "2026-06" });

    expect(permiso.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(permiso.expiresInS).toBe(60);
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
  });

  it("un técnico no puede pedir el enlace (no puede pedir el informe)", async () => {
    const { descargas, m } = await conDatos();

    await expect(descargas.issue(m.actor("tecnico"), { mes: "2026-06" })).rejects.toMatchObject({
      code: "no_autorizado",
    });
  });

  it("un mes no válido se rechaza al pedir el enlace, no al abrirlo", async () => {
    const { descargas, admin } = await conDatos();

    await expect(descargas.issue(admin, { mes: "2026-13" })).rejects.toMatchObject({
      code: "entrada_invalida",
    });
  });

  it("un alias de otro técnico fuera de su ámbito se rechaza ya al pedir el enlace", async () => {
    const { descargas, m } = await conDatos();

    await expect(
      descargas.issue(m.actor("responsable"), {
        mes: "2026-06",
        ambito: "equipo",
        tecnico: "TEC-0001",
      }),
    ).rejects.toMatchObject({ code: "no_autorizado" });
  });
});

describe("deliver: abrir el enlace con la sesión ya iniciada", () => {
  it("entrega el .xlsx a la misma persona, con su nombre de archivo, y audita la descarga", async () => {
    const { descargas, admin, identidadDe, m } = await conDatos();
    const { code } = await descargas.issue(admin, { mes: "2026-06" });

    const entrega = await descargas.deliver(code, identidadDe(admin));

    expect(entrega?.filename).toBe("informe-2026-06.xlsx");
    expect([entrega?.bytes[0], entrega?.bytes[1]]).toEqual([0x50, 0x4b]);
    const hojas = await hojasDe(Buffer.from(entrega?.bytes ?? []));
    expect([...hojas.keys()].sort()).toEqual(["Registro", "Resumen"]);
    const entradas = m.auditChanges.events().filter((e) => e.resourceType === "consulta");
    expect(entradas).toHaveLength(1);
    expect(entradas[0]).toMatchObject({
      actor: admin.id,
      action: "consultar_detalle",
      reason: "Informe mensual: descargar",
      after: { operacion: "descargar", mes: "2026-06", ambito: "global" },
    });
    expect(JSON.stringify(entradas)).not.toContain("Título confidencial");
  });

  it("el permiso es de un solo uso: la segunda vez no entrega nada", async () => {
    const { descargas, admin, identidadDe } = await conDatos();
    const { code } = await descargas.issue(admin, { mes: "2026-06" });
    await descargas.deliver(code, identidadDe(admin));

    expect(await descargas.deliver(code, identidadDe(admin))).toBeNull();
  });

  it("otra persona que abre el enlace no recibe nada, y el permiso queda gastado y sin auditoría", async () => {
    const { descargas, admin, identidadDe, m } = await conDatos();
    const otra = m.actor("administracion");
    const { code } = await descargas.issue(admin, { mes: "2026-06" });

    expect(await descargas.deliver(code, identidadDe(otra))).toBeNull();
    expect(await descargas.deliver(code, identidadDe(admin))).toBeNull();
    expect(m.auditChanges.events().filter((e) => e.resourceType === "consulta")).toEqual([]);
  });

  it("caduca al minuto: ni siquiera la misma persona recibe nada", async () => {
    const { descargas, admin, identidadDe, ahora } = await conDatos();
    const { code } = await descargas.issue(admin, { mes: "2026-06" });
    ahora.valor += 60_000;

    expect(await descargas.deliver(code, identidadDe(admin))).toBeNull();
  });

  it("un código inventado o con formato inválido no entrega nada ni lanza", async () => {
    const { descargas, admin, identidadDe } = await conDatos();

    for (const codigo of [
      "",
      "x",
      "a".repeat(43),
      "../../etc/passwd",
      "__proto__",
      "a".repeat(500),
    ]) {
      expect(await descargas.deliver(codigo, identidadDe(admin))).toBeNull();
    }
  });

  it("se genera al abrir el enlace con los datos de ese momento, no con los de cuando se pidió", async () => {
    const { descargas, admin, identidadDe, m } = await conDatos();
    const { code } = await descargas.issue(admin, { mes: "2026-06" });
    const otro = m.tecnico("TEC-0002");
    await m.sesion(await m.tarea(otro.id), en(6, 10, 7), en(6, 10, 9));

    const entrega = await descargas.deliver(code, identidadDe(admin));

    const registro = (await hojasDe(Buffer.from(entrega?.bytes ?? []))).get("Registro") ?? [];
    expect(JSON.stringify(registro)).toContain("TEC-0002");
  });

  it("conserva el rol con el que se pidió: un responsable no se convierte en administración", async () => {
    const { descargas, m, identidadDe } = await conDatos();
    const jefe = m.actor("responsable");
    const { code } = await descargas.issue(jefe, { mes: "2026-06" });

    const entrega = await descargas.deliver(code, identidadDe(jefe));

    const registro = (await hojasDe(Buffer.from(entrega?.bytes ?? []))).get("Registro") ?? [];
    expect(JSON.stringify(registro)).not.toContain("TEC-0001");
  });

  it("si la auditoría falla, no se entrega el archivo y el error sube (sin rastro no hay datos)", async () => {
    const e = await conDatos();
    const descargasFallidas = createReportDownloads({
      grants: e.grants,
      reportService: e.m.reportService,
      auditChanges: { record: () => Promise.reject(new Error("fallo con detalle interno")) },
      resolveInternalId: (identidad) => Promise.resolve(identidad.subject),
      now: () => new Date(NOW),
      ttlSeconds: 60,
    });
    const { code } = await descargasFallidas.issue(e.admin, { mes: "2026-06" });

    await expect(descargasFallidas.deliver(code, e.identidadDe(e.admin))).rejects.toThrow();
  });

  it("si resolver la identidad falla, no se entrega nada", async () => {
    const e = await conDatos();
    const rota = createReportDownloads({
      grants: e.grants,
      reportService: e.m.reportService,
      auditChanges: e.m.auditChanges,
      resolveInternalId: () => Promise.reject(new Error("base caída")),
      now: () => new Date(NOW),
      ttlSeconds: 60,
    });
    const { code } = await rota.issue(e.admin, { mes: "2026-06" });

    await expect(rota.deliver(code, e.identidadDe(e.admin))).rejects.toThrow();
  });
});
