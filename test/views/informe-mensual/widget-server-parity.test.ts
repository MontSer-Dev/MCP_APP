// El widget «Informe mensual» solo puede importar de su carpeta (views-self-contained.test.ts), así que guarda
// copias de piezas del contrato del servidor. Esta prueba vigila que no se separen: códigos de error, nombre de
// la vista, herramientas que llama, nombre del archivo, forma del enlace y formas de los filtros.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CODIGOS_DE_ERROR } from "../../../src/mcp/error-codes.ts";
import {
  INFORME_VIEW,
  MAX_MOTIVO_INFORME,
  descargarInformeSalida,
  generarInformeSalida,
  informeEntrada,
} from "../../../src/mcp/report-contracts.ts";
import { CODIGOS_DEL_CONTRATO } from "../../../views/informe-mensual/tool-error-message.ts";

const VIEWS = new URL("../../../views/", import.meta.url);
const CARPETA = new URL("informe-mensual/", VIEWS);
const HERRAMIENTAS = new URL("../../../src/mcp/tools/", import.meta.url);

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

function codigoDeHerramientas(): string {
  return readdirSync(HERRAMIENTAS)
    .filter((fichero) => fichero.endsWith(".ts"))
    .map((fichero) => readFileSync(new URL(fichero, HERRAMIENTAS), "utf8"))
    .join("\n");
}

function expresionDelWidget(nombre: string): RegExp {
  const coincidencia = new RegExp(`const ${nombre} = /(.*)/(\\w*);`).exec(fuenteDelWidget());
  return new RegExp(coincidencia?.[1] ?? "(?!)", coincidencia?.[2] ?? "");
}

describe("el widget del informe y el servidor no se separan", () => {
  it("los códigos de error del widget son los del contrato", () => {
    expect([...CODIGOS_DEL_CONTRATO]).toEqual([...CODIGOS_DE_ERROR]);
  });

  it("INFORME_VIEW coincide con la carpeta del widget", () => {
    expect(INFORME_VIEW).toBe("informe-mensual");
    expect(existsSync(new URL(`${INFORME_VIEW}/view.tsx`, VIEWS))).toBe(true);
  });

  it("las herramientas que llama el widget son exactamente las dos del informe y están registradas", () => {
    const llamadas = herramientasQueLlama();
    const servidor = codigoDeHerramientas();

    expect(new Set(llamadas)).toEqual(new Set(["generar_informe", "descargar_informe"]));
    for (const nombre of llamadas) {
      expect(servidor, nombre).toContain(`claimToolName(server, "${nombre}")`);
    }
  });

  it("el máximo del motivo es el del contrato", () => {
    expect(
      new RegExp(`const MAX_MOTIVO = ${String(MAX_MOTIVO_INFORME)};`).test(fuenteDelWidget()),
    ).toBe(true);
  });

  it("el nombre de archivo que acepta el widget es el que acepta el contrato", () => {
    const widget = expresionDelWidget("NOMBRE_ARCHIVO");
    const base = { enlace: "https://localhost/descargas/" + "A".repeat(43), caduca_en_s: 60 };
    for (const nombre of [
      "informe-2026-10.xlsx",
      "informe-2026-1.xlsx",
      "../informe-2026-10.xlsx",
      "informe-2026-10.xlsx\n",
    ]) {
      expect(widget.test(nombre), nombre).toBe(
        descargarInformeSalida.safeParse({ ...base, nombre }).success,
      );
    }
  });

  it("los campos que lee el widget de descargar_informe existen en descargarInformeSalida y ya no hay base64", () => {
    const campos = Object.keys(descargarInformeSalida.shape);
    for (const campo of ["nombre", "enlace", "caduca_en_s"]) {
      expect(campos, campo).toContain(campo);
      expect(fuenteDelWidget(), campo).toContain(campo);
    }
    expect(campos).toHaveLength(3);
    expect(fuenteDelWidget()).not.toContain("archivo_base64");
  });

  it("el alias y los identificadores que acepta el widget son los que acepta informeEntrada", () => {
    const alias = expresionDelWidget("ALIAS");
    const uuid = expresionDelWidget("UUID_V4");
    const id = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
    for (const valor of [
      "TEC-0001",
      "TEC-123456",
      "TEC-1",
      "tec-0001",
      "TEC-0001x",
      "Juan Pérez",
    ]) {
      expect(alias.test(valor), valor).toBe(
        informeEntrada.safeParse({ mes: "2026-10", tecnico: valor }).success,
      );
    }
    for (const valor of [
      id,
      id.toUpperCase(),
      "7c2b8c1e-abcd-1abc-8abc-abcdefabcd01",
      "no-es-uuid",
    ]) {
      expect(uuid.test(valor), valor).toBe(
        informeEntrada.safeParse({ mes: "2026-10", cliente_id: valor }).success,
      );
    }
  });

  it("los campos que lee el widget de la respuesta existen en generarInformeSalida", () => {
    const campos = Object.keys(generarInformeSalida.shape);
    for (const campo of [
      "mes",
      "ambito",
      "detalle",
      "sesiones",
      "total_horas_imputadas",
      "total_horas_reales",
      "horas_sin_presupuesto",
    ]) {
      expect(campos, campo).toContain(campo);
      expect(fuenteDelWidget(), campo).toContain(campo);
    }
  });

  it("los campos que envía el widget existen en informeEntrada", () => {
    const campos = Object.keys(informeEntrada.shape);
    for (const campo of ["mes", "ambito", "tecnico", "cliente_id", "bloque_id", "motivo"]) {
      expect(campos, campo).toContain(campo);
    }
  });
});
