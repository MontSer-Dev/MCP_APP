// Utilidades de las pruebas del widget «Informe mensual» (Parte 13, T7). mcp-use no publica utilidades de
// prueba para las vistas: se simulan los hooks, el mismo módulo que importa el widget. Los datos de generar_informe
// se construyen con el esquema Zod real del servidor; el de descargar_informe (enlace de un solo uso) es una copia
// del contrato nuevo { nombre, enlace, caduca_en_s }.
import { vi, type Mock } from "vitest";
import {
  generarInformeSalida,
  type GenerarInformeSalida,
} from "../../../src/mcp/report-contracts.ts";

export const ID_CLIENTE = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
export const ID_BLOQUE = "bd2b8c1e-abcd-4abc-8abc-abcdefabcd01";
// 43 caracteres base64url, como el token real de la descarga.
export const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
export const ENLACE = `https://localhost/descargas/${TOKEN}`;
export const ENLACE_2 = "https://localhost/descargas/ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210-_ZyXwV";

export const hooks = {
  useCallTool: vi.fn(),
  abrirExterno: vi.fn(),
  useOpenExternal: vi.fn(),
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

export function respuestaGenerar(parcial: Partial<GenerarInformeSalida> = {}) {
  return { structuredContent: totales(parcial) };
}

// Respuesta de descargar_informe; el parcial permite meter valores inválidos a propósito.
export function respuestaDescargar(parcial: Record<string, unknown> = {}) {
  return {
    structuredContent: {
      nombre: "informe-2026-10.xlsx",
      enlace: ENLACE,
      caduca_en_s: 60,
      ...parcial,
    },
  };
}

export function prepararLlamadas() {
  hooks.useCallTool.mockImplementation((nombre: string) => ({
    callTool: herramienta(nombre),
    data: undefined,
    error: undefined,
    isPending: false,
  }));
}
