// Utilidades de las pruebas del widget «Informe mensual» (Parte 13, T7). mcp-use no publica utilidades de
// prueba para las vistas: se simulan los hooks, el mismo módulo que importa el widget, y la descarga al host
// (download-file.ts). Los datos se construyen con los esquemas Zod reales del servidor.
import { vi, type Mock } from "vitest";
import {
  XLSX_MIME,
  descargarInformeSalida,
  generarInformeSalida,
  type DescargarInformeSalida,
  type GenerarInformeSalida,
} from "../../../src/mcp/report-contracts.ts";

export const ID_CLIENTE = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
export const ID_BLOQUE = "bd2b8c1e-abcd-4abc-8abc-abcdefabcd01";
// Base64 de unos bytes cualquiera que no son un libro real: la prueba no abre el archivo.
export const ARCHIVO_BASE64 = "UEsDBBQAAAAIAA==";

export const hooks = {
  useCallTool: vi.fn(),
  descargarArchivo: vi.fn(),
  herramientas: new Map<string, Mock>(),
};

export function herramienta(nombre: string): Mock {
  let fn = hooks.herramientas.get(nombre);
  if (fn === undefined) {
    fn = vi.fn();
    hooks.herramientas.set(nombre, fn);
  }
  return fn;
}

// Nombres de las herramientas que el widget llegó a llamar (con al menos una llamada).
export function herramientasLlamadas(): string[] {
  return [...hooks.herramientas.entries()]
    .filter(([, fn]) => fn.mock.calls.length > 0)
    .map(([nombre]) => nombre);
}

export function totales(parcial: Partial<GenerarInformeSalida> = {}): GenerarInformeSalida {
  return generarInformeSalida.parse({
    mes: "2026-10",
    ambito: "propio",
    detalle: true,
    sesiones: 42,
    total_horas_imputadas: 120.5,
    total_horas_reales: 130,
    horas_sin_presupuesto: 6.25,
    ...parcial,
  });
}

export function archivo(parcial: Partial<DescargarInformeSalida> = {}): DescargarInformeSalida {
  return descargarInformeSalida.parse({
    nombre_archivo: "informe-2026-10.xlsx",
    tipo_mime: XLSX_MIME,
    tamano_bytes: 4096,
    ...parcial,
  });
}

export function respuestaGenerar(parcial: Partial<GenerarInformeSalida> = {}) {
  return { structuredContent: totales(parcial) };
}

export function respuestaDescargar(base64: string = ARCHIVO_BASE64) {
  return { structuredContent: archivo(), _meta: { archivo_base64: base64 } };
}

export function prepararLlamadas() {
  hooks.useCallTool.mockImplementation((nombre: string) => ({
    callTool: herramienta(nombre),
    data: undefined,
    error: undefined,
    isPending: false,
  }));
}
