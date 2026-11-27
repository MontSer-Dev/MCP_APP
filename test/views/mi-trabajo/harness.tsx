// Utilidades de las pruebas del widget «Mi trabajo» (Parte 12, D13). mcp-use no publica utilidades de prueba
// para las vistas: se simulan useToolContext y useCallTool, el mismo módulo que importa el widget. Cada
// herramienta tiene su propia función simulada, para comprobar qué herramienta se llamó y con qué argumentos.
import { vi, type Mock } from "vitest";
import { miTrabajoSalida, type MiTrabajoSalida } from "../../../src/mcp/hours-contracts.ts";

export const ID_TAREA_A = "3f2b8c1e-abcd-4abc-8abc-abcdefabcde1";
export const ID_TAREA_B = "3f2b8c1e-abcd-4abc-8abc-abcdefabcde2";
export const ID_TAREA_C = "3f2b8c1e-abcd-4abc-8abc-abcdefabcde3";
export const ID_SESION_1 = "5a2b8c1e-abcd-4abc-8abc-abcdefabcd01";
export const ID_SESION_2 = "5a2b8c1e-abcd-4abc-8abc-abcdefabcd02";
export const ID_CLIENTE = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
export const ID_PRESUPUESTO = "9d2b8c1e-abcd-4abc-8abc-abcdefabcd01";
export const ID_PROYECTO = "ad2b8c1e-abcd-4abc-8abc-abcdefabcd01";

export const hooks = {
  useToolContext: vi.fn(),
  useCallTool: vi.fn(),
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

// Salida de mi_trabajo validada con el esquema real del servidor: el widget se prueba con datos que el
// servidor de verdad puede enviar.
export function salida(parcial: Partial<MiTrabajoSalida> = {}): MiTrabajoSalida {
  return miTrabajoSalida.parse({
    dia: "2026-11-26",
    cronometros: [],
    tareas: [
      { id: ID_TAREA_A, titulo: "Revisión de red", cliente_id: null, empezada: false },
      { id: ID_TAREA_B, titulo: "Migración de correo", cliente_id: ID_CLIENTE, empezada: true },
    ],
    tareas_total: 2,
    total_imputado_hoy: 5.67,
    ...parcial,
  });
}

export function cronometro(
  sesion: string,
  tarea: string,
  titulo: string,
  inicio: string,
  revisar = false,
) {
  return {
    sesion_id: sesion,
    tarea_id: tarea,
    titulo,
    inicio,
    inicio_local: "2026-11-26 10:00",
    revisar,
  };
}

export function contextoListo(datos: MiTrabajoSalida) {
  hooks.useToolContext.mockReturnValue({ status: "ready", toolInput: {}, toolOutput: datos });
}

export function prepararLlamadas(datosActualizados?: MiTrabajoSalida) {
  hooks.useCallTool.mockImplementation((nombre: string) => ({
    callTool: herramienta(nombre),
    data:
      nombre === "mi_trabajo" && datosActualizados !== undefined
        ? { structuredContent: datosActualizados }
        : undefined,
    error: undefined,
    isPending: false,
  }));
}
