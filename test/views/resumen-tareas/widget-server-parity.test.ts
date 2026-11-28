// El widget «Resumen de tareas» solo puede importar de su carpeta (views-self-contained.test.ts). Esta prueba vigila
// que lo que llama coincide con el servidor: solo dos herramientas de lectura, existentes en el catálogo y visibles
// para la App, y que sus copias de contrato (UUID, campos que lee) siguen siendo las del servidor.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listarPresupuestosSalida } from "../../../src/mcp/contracts.ts";
import { consultarHorasEntrada } from "../../../src/mcp/hours-contracts.ts";
import { resumenTareasSalida } from "../../../src/mcp/summary-contracts.ts";

const CARPETA = new URL("../../../views/resumen-tareas/", import.meta.url);

interface EntradaDelCatalogo {
  readonly name: string;
  readonly annotations?: { readonly readOnlyHint?: boolean };
  readonly _meta?: { readonly ui?: { readonly visibility?: readonly string[] } };
}

const CATALOGO = JSON.parse(
  readFileSync(new URL("../../../src/security/tool-catalog.json", import.meta.url), "utf8"),
) as readonly EntradaDelCatalogo[];

function fuenteDelWidget(): string {
  return readdirSync(CARPETA)
    .filter((fichero) => /\.(ts|tsx)$/.test(fichero))
    .map((fichero) => readFileSync(new URL(fichero, CARPETA), "utf8"))
    .join("\n");
}

function herramientasQueLlama(): string[] {
  return [...fuenteDelWidget().matchAll(/useCallTool\(\s*["']([^"']+)["']/g)].map(
    (m) => m[1] ?? "",
  );
}

describe("el widget del resumen y el servidor no se separan", () => {
  it("las herramientas que llama son exactamente consultar_horas y listar_presupuestos", () => {
    expect(herramientasQueLlama().sort()).toEqual(["consultar_horas", "listar_presupuestos"]);
  });

  it.each(["consultar_horas", "listar_presupuestos"])(
    "%s existe en el catálogo, es de solo lectura y la App la ve",
    (nombre) => {
      const entrada = CATALOGO.find((herramienta) => herramienta.name === nombre);
      expect(entrada, nombre).toBeDefined();
      expect(entrada?.annotations?.readOnlyHint).toBe(true);
      const visibilidad = entrada?._meta?.ui?.visibility;
      expect(visibilidad === undefined || visibilidad.includes("app")).toBe(true);
    },
  );

  it("no llama a ninguna herramienta de escritura ni usa useSendFollowUp", () => {
    expect(fuenteDelWidget()).not.toContain("useSendFollowUp");
    for (const nombre of herramientasQueLlama()) {
      const entrada = CATALOGO.find((herramienta) => herramienta.name === nombre);
      expect(entrada?.annotations?.readOnlyHint, nombre).toBe(true);
    }
  });

  it("los campos que envía el widget existen en consultarHorasEntrada", () => {
    const campos = Object.keys(consultarHorasEntrada.shape);
    for (const campo of ["desde", "hasta", "cliente_id", "presupuesto_id"]) {
      expect(campos, campo).toContain(campo);
      expect(fuenteDelWidget(), campo).toContain(campo);
    }
  });

  it("los campos que lee el widget de listar_presupuestos existen en el contrato", () => {
    const campos = Object.keys(listarPresupuestosSalida.shape.presupuestos.element.shape);
    for (const campo of ["id", "numero", "estado", "activo"]) {
      expect(campos, campo).toContain(campo);
      expect(fuenteDelWidget(), campo).toContain(campo);
    }
  });

  it("los campos que lee el widget de resumen_tareas existen en el contrato", () => {
    const campos = Object.keys(resumenTareasSalida.shape.por_cliente.element.shape);
    for (const campo of ["cliente_id", "cliente_nombre", "contenido_sospechoso"]) {
      expect(campos, campo).toContain(campo);
      expect(fuenteDelWidget(), campo).toContain(campo);
    }
  });

  it("el UUID que acepta el widget es el que acepta el servidor", () => {
    const coincidencia = /const UUID_V4 = \/(.*)\/(\w*);/.exec(fuenteDelWidget());
    const widget = new RegExp(coincidencia?.[1] ?? "(?!)", coincidencia?.[2] ?? "");
    const id = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
    for (const valor of [
      id,
      id.toUpperCase(),
      "7c2b8c1e-abcd-1abc-8abc-abcdefabcd01",
      "no-es-uuid",
    ]) {
      expect(widget.test(valor), valor).toBe(
        consultarHorasEntrada.safeParse({
          desde: "2026-11-01",
          hasta: "2026-11-30",
          cliente_id: valor,
        }).success,
      );
    }
  });
});
