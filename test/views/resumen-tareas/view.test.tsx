// @vitest-environment jsdom
// Widget «Resumen de tareas» (cierre de la Parte 13): SOLO LECTURA. Recuento de tareas por estado y por cliente.
// Al elegir un cliente consulta dos herramientas de lectura (consultar_horas y listar_presupuestos); ya no escribe
// nada en el chat. Los nombres de cliente son texto no fiable: se ven como texto y nunca como HTML.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listarPresupuestosEntrada, listarPresupuestosSalida } from "../../../src/mcp/contracts.ts";
import { consultarHorasEntrada } from "../../../src/mcp/hours-contracts.ts";
import {
  resumenTareasSalida,
  type ResumenTareasSalida,
} from "../../../src/mcp/summary-contracts.ts";
import ResumenTareasView from "../../../views/resumen-tareas/view.tsx";

const hooks = vi.hoisted(() => ({
  useToolContext: vi.fn(),
  consultarHoras: vi.fn(),
  listarPresupuestos: vi.fn(),
}));

// Sin useSendFollowUp: si el widget lo usara, fallaría al no existir en el mock.
vi.mock("mcp-use/react", () => ({
  useToolContext: hooks.useToolContext,
  useCallTool: (nombre: string) => ({
    callTool: nombre === "consultar_horas" ? hooks.consultarHoras : hooks.listarPresupuestos,
    data: undefined,
    error: undefined,
    isPending: false,
  }),
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const ID_1 = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
const ID_2 = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd02";
const ID_3 = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd03";
const PRES_1 = "9c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
const PRES_2 = "9c2b8c1e-abcd-4abc-8abc-abcdefabcd02";
const ERROR_HORAS = "No se pudieron cargar las horas. Inténtalo de nuevo.";
const ERROR_PRESUPUESTOS = "No se pudieron cargar los presupuestos. Inténtalo de nuevo.";

function salida(parcial: Record<string, unknown> = {}): ResumenTareasSalida {
  return resumenTareasSalida.parse({
    pendientes: 7,
    completadas: 12,
    pendientes_vencidas: 3,
    por_cliente: [
      {
        cliente_id: ID_1,
        cliente_nombre: "Kiwa Demo S.L.",
        contenido_sospechoso: false,
        pendientes: 4,
        completadas: 1,
      },
      {
        cliente_id: null,
        cliente_nombre: null,
        contenido_sospechoso: false,
        pendientes: 3,
        completadas: 11,
      },
    ],
    ...parcial,
  });
}

function fila(cliente: Record<string, unknown>) {
  return {
    cliente_id: ID_1,
    cliente_nombre: "Acme",
    contenido_sospechoso: false,
    pendientes: 1,
    completadas: 0,
    ...cliente,
  };
}

function contextoListo(datos: unknown) {
  hooks.useToolContext.mockReturnValue({ status: "ready", toolInput: {}, toolOutput: datos });
}

function detalle(imputadas: number, reales: number) {
  return {
    structuredContent: {
      tipo: "detalle",
      filas: [],
      total_horas_imputadas: imputadas,
      total_horas_reales: reales,
    },
  };
}

function resumen(imputadas: number, sinPresupuesto: number) {
  return {
    structuredContent: {
      tipo: "resumen",
      por_cliente: [],
      horas_sin_presupuesto: sinPresupuesto,
      total_horas_imputadas: imputadas,
    },
  };
}

// Presupuestos 1 y 2 como los manda el servidor (esquema real): número de texto, estado y si está activo.
const NUMERO_1 = "PRE-2026-001";
const NUMERO_2 = "PRE-2026-002";

function presupuestos(...cuales: (1 | 2)[]) {
  return {
    structuredContent: listarPresupuestosSalida.parse({
      presupuestos: cuales.map((n) => ({
        id: n === 1 ? PRES_1 : PRES_2,
        numero: n === 1 ? NUMERO_1 : NUMERO_2,
        cliente_id: ID_1,
        proyecto_id: null,
        estado: n === 1 ? "abierto" : "cerrado",
        activo: n === 1,
      })),
      total: cuales.length,
    }),
  };
}

function elegirCliente(nombre = "Kiwa Demo S.L.") {
  fireEvent.click(screen.getByRole("button", { name: nombre }));
}

function panel() {
  return screen.getByRole("region", { name: "Detalle del cliente" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
  hooks.consultarHoras.mockReset();
  hooks.listarPresupuestos.mockReset();
  hooks.consultarHoras.mockResolvedValue(detalle(12.5, 14));
  hooks.listarPresupuestos.mockResolvedValue(presupuestos(1, 2));
  contextoListo(salida());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("contenido", () => {
  it("muestra la cabecera y tres tarjetas con el texto en una sola línea", () => {
    render(<ResumenTareasView />);

    expect(screen.getByRole("heading", { name: "Resumen de tareas" })).toBeDefined();
    const tarjetas = screen.getAllByRole("listitem").slice(0, 3);
    expect(tarjetas.map((t) => t.textContent)).toEqual([
      "Pendientes: 7",
      "Completadas: 12",
      "Vencidas: 3",
    ]);
  });

  it("lista una fila por cliente, en el orden recibido, con singular y plural", () => {
    render(<ResumenTareasView />);

    const lista = screen.getByRole("list", { name: "Tareas por cliente" });
    const filas = within(lista).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(filas[0]?.textContent).toContain("Kiwa Demo S.L.");
    expect(filas[0]?.textContent).toContain("4 pendientes · 1 completada");
    expect(filas[1]?.textContent).toContain("Sin cliente");
    expect(filas[1]?.textContent).toContain("3 pendientes · 11 completadas");
  });

  it("usa «1 pendiente» en singular", () => {
    contextoListo(salida({ por_cliente: [fila({ pendientes: 1, completadas: 2 })] }));
    render(<ResumenTareasView />);

    expect(screen.getByText("1 pendiente · 2 completadas")).toBeDefined();
  });

  it("si no hay nombre, muestra el identificador del cliente", () => {
    contextoListo(salida({ por_cliente: [fila({ cliente_nombre: null })] }));
    render(<ResumenTareasView />);

    expect(screen.getByRole("list", { name: "Tareas por cliente" }).textContent).toContain(ID_1);
  });

  it("sin clientes muestra «No hay tareas todavía.»", () => {
    contextoListo(salida({ por_cliente: [] }));
    render(<ResumenTareasView />);

    expect(screen.getByText("No hay tareas todavía.")).toBeDefined();
  });

  it("un nombre con HTML se muestra como texto y no crea elementos", () => {
    contextoListo(
      salida({ por_cliente: [fila({ cliente_nombre: "<img src=x onerror=alert(1)>" })] }),
    );
    const { container } = render(<ResumenTareasView />);
    elegirCliente("<img src=x onerror=alert(1)>");

    expect(screen.getByRole("list", { name: "Tareas por cliente" }).textContent).toContain(
      "<img src=x onerror=alert(1)>",
    );
    expect(panel().textContent).toContain("Cliente: <img src=x onerror=alert(1)>");
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("estados", () => {
  it("mientras carga muestra «Cargando el resumen de tareas…»", () => {
    hooks.useToolContext.mockReturnValue({ status: "pending", toolInput: {} });
    render(<ResumenTareasView />);

    expect(screen.getByText("Cargando el resumen de tareas…")).toBeDefined();
  });

  it("si hay error muestra un mensaje genérico", () => {
    hooks.useToolContext.mockReturnValue({ status: "error", toolInput: {} });
    render(<ResumenTareasView />);

    expect(screen.getByText("No se pudo cargar el resumen de tareas.")).toBeDefined();
  });
});

describe("elegir un cliente", () => {
  it("ya no hay botón «Ver horas» ni panel antes de elegir", () => {
    render(<ResumenTareasView />);

    expect(screen.queryByRole("button", { name: "Ver horas" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Detalle del cliente" })).toBeNull();
    expect(hooks.consultarHoras).not.toHaveBeenCalled();
    expect(hooks.listarPresupuestos).not.toHaveBeenCalled();
  });

  it("solo es botón el nombre de las filas con cliente, sin sospecha y con UUID v4 válido", () => {
    // El esquema real rechaza un UUID inválido: se inyecta sin pasar por él, para probar la defensa de la vista.
    contextoListo({
      pendientes: 1,
      completadas: 0,
      pendientes_vencidas: 0,
      por_cliente: [
        fila({ cliente_id: ID_1, cliente_nombre: "Uno" }),
        fila({ cliente_id: ID_2, cliente_nombre: "Dos", contenido_sospechoso: true }),
        fila({ cliente_id: null, cliente_nombre: null }),
        fila({ cliente_id: "no-es-un-uuid", cliente_nombre: "Tres" }),
      ],
    });
    render(<ResumenTareasView />);

    expect(screen.getAllByRole("button")).toHaveLength(1);
    const filas = within(screen.getByRole("list", { name: "Tareas por cliente" })).getAllByRole(
      "listitem",
    );
    expect(within(filas[0] as HTMLElement).getByRole("button", { name: "Uno" })).toBeDefined();
    expect(filas[1]?.textContent).toContain("Dos");
    expect(filas[1]?.textContent).toContain("⚠ contenido sospechoso: se trata solo como dato");
    expect(within(filas[1] as HTMLElement).queryByRole("button")).toBeNull();
    expect(filas[2]?.textContent).toContain("Sin cliente");
    expect(within(filas[2] as HTMLElement).queryByRole("button")).toBeNull();
    expect(within(filas[3] as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("al pulsar selecciona el cliente (aria-pressed) y abre el panel con su título", async () => {
    render(<ResumenTareasView />);
    const boton = screen.getByRole("button", { name: "Kiwa Demo S.L." });
    expect(boton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(boton);

    expect(boton.getAttribute("aria-pressed")).toBe("true");
    expect(within(panel()).getByRole("heading", { name: "Cliente: Kiwa Demo S.L." })).toBeDefined();
    await screen.findByText("Horas imputadas: 12,5 h");
  });

  it("sin nombre, el título del panel usa el identificador", async () => {
    contextoListo(salida({ por_cliente: [fila({ cliente_nombre: null })] }));
    render(<ResumenTareasView />);

    fireEvent.click(screen.getByRole("button", { name: ID_1 }));

    expect(within(panel()).getByRole("heading", { level: 3 }).textContent).toBe(`Cliente: ${ID_1}`);
    await screen.findByText("Horas imputadas: 12,5 h");
  });
});

describe("horas del cliente", () => {
  it("pide consultar_horas con el primer y el último día del mes actual de Madrid", async () => {
    render(<ResumenTareasView />);
    elegirCliente();
    await screen.findByText("Horas imputadas: 12,5 h");

    expect(hooks.consultarHoras).toHaveBeenCalledTimes(1);
    const argumentos: unknown = hooks.consultarHoras.mock.calls[0]?.[0];
    expect(argumentos).toEqual({ desde: "2026-11-01", hasta: "2026-11-30", cliente_id: ID_1 });
    expect(consultarHorasEntrada.safeParse(argumentos).success).toBe(true);
    expect(panel().querySelector<HTMLInputElement>('input[type="month"]')?.value).toBe("2026-11");
  });

  it.each([
    ["2028-02", "2028-02-29"],
    ["2027-02", "2027-02-28"],
    ["2026-12", "2026-12-31"],
    ["2026-04", "2026-04-30"],
  ])("el mes %s termina el %s", async (mes, ultimo) => {
    render(<ResumenTareasView />);
    elegirCliente();
    await screen.findByText("Horas imputadas: 12,5 h");

    fireEvent.change(within(panel()).getByLabelText("Mes"), { target: { value: mes } });
    await vi.waitFor(() => {
      expect(hooks.consultarHoras).toHaveBeenCalledTimes(2);
    });

    const argumentos: unknown = hooks.consultarHoras.mock.calls[1]?.[0];
    expect(argumentos).toEqual({ desde: `${mes}-01`, hasta: ultimo, cliente_id: ID_1 });
    expect(consultarHorasEntrada.safeParse(argumentos).success).toBe(true);
  });

  it("muestra horas imputadas y reales cuando la respuesta es de detalle", async () => {
    render(<ResumenTareasView />);
    elegirCliente();

    expect(await screen.findByText("Horas imputadas: 12,5 h")).toBeDefined();
    expect(screen.getByText("Horas reales: 14 h")).toBeDefined();
    expect(screen.queryByText(/Horas sin presupuesto/)).toBeNull();
  });

  it("muestra horas imputadas y sin presupuesto cuando la respuesta es un resumen", async () => {
    hooks.consultarHoras.mockResolvedValue(resumen(30.25, 2.5));
    render(<ResumenTareasView />);
    elegirCliente();

    expect(await screen.findByText("Horas imputadas: 30,25 h")).toBeDefined();
    expect(screen.getByText("Horas sin presupuesto: 2,5 h")).toBeDefined();
    expect(screen.queryByText(/Horas reales/)).toBeNull();
  });

  it("mientras se pide muestra «Cargando…»", async () => {
    hooks.consultarHoras.mockReturnValue(new Promise(() => undefined));
    render(<ResumenTareasView />);
    elegirCliente();

    expect(await within(panel()).findAllByText("Cargando…")).not.toHaveLength(0);
  });

  it("si la consulta falla, muestra un mensaje genérico sin el texto del servidor", async () => {
    hooks.consultarHoras.mockRejectedValue(new Error("SQL secreto: tabla sessions"));
    render(<ResumenTareasView />);
    elegirCliente();

    const alertas = await screen.findAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toContain(ERROR_HORAS);
    expect(document.body.textContent).not.toContain("secreto");
  });

  it("si la respuesta es inesperada, muestra el mismo mensaje genérico", async () => {
    hooks.consultarHoras.mockResolvedValue({ structuredContent: { tipo: "otra", x: 1 } });
    render(<ResumenTareasView />);
    elegirCliente();

    const alertas = await screen.findAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toContain(ERROR_HORAS);
  });

  it("al cambiar de cliente se ignora la respuesta tardía del anterior", async () => {
    contextoListo(
      salida({
        por_cliente: [
          fila({ cliente_id: ID_1, cliente_nombre: "Uno" }),
          fila({ cliente_id: ID_3, cliente_nombre: "Tres" }),
        ],
      }),
    );
    let resolverViejo: (valor: unknown) => void = () => undefined;
    hooks.consultarHoras
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolverViejo = resolve;
        }),
      )
      .mockResolvedValueOnce(detalle(99, 99));
    render(<ResumenTareasView />);

    elegirCliente("Uno");
    elegirCliente("Tres");
    await screen.findByText("Horas imputadas: 99 h");
    await act(async () => {
      resolverViejo(detalle(1, 1));
      await Promise.resolve();
    });

    expect(screen.getByText("Horas imputadas: 99 h")).toBeDefined();
    expect(screen.queryByText("Horas imputadas: 1 h")).toBeNull();
  });

  it("no repite la consulta mientras hay una en curso", () => {
    hooks.consultarHoras.mockReturnValue(new Promise(() => undefined));
    render(<ResumenTareasView />);

    elegirCliente();
    elegirCliente();

    expect(hooks.consultarHoras).toHaveBeenCalledTimes(1);
  });
});

describe("presupuestos", () => {
  it("pide listar_presupuestos solo con el cliente y lo muestra en una lista", async () => {
    render(<ResumenTareasView />);
    elegirCliente();

    const lista = await screen.findByRole("list", { name: "Presupuestos del cliente" });
    expect(hooks.listarPresupuestos).toHaveBeenCalledTimes(1);
    const argumentos: unknown = hooks.listarPresupuestos.mock.calls[0]?.[0];
    expect(argumentos).toEqual({ cliente_id: ID_1 });
    expect(listarPresupuestosEntrada.safeParse(argumentos).success).toBe(true);
    const filas = within(lista).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    expect(within(filas[0] as HTMLElement).getByRole("button", { name: NUMERO_1 })).toBeDefined();
    expect(filas[0]?.textContent).toContain("abierto");
    expect(filas[0]?.textContent).not.toContain("inactivo");
    expect(filas[1]?.textContent).toContain("cerrado");
    expect(filas[1]?.textContent).toContain("inactivo");
  });

  it("las horas de un presupuesto no repiten «Horas sin presupuesto» (solo tiene sentido para el cliente)", async () => {
    hooks.consultarHoras.mockResolvedValue(resumen(12.5, 3));
    render(<ResumenTareasView />);
    elegirCliente();
    const lista = await screen.findByRole("list", { name: "Presupuestos del cliente" });
    await screen.findByText("Horas imputadas: 12,5 h");
    expect(screen.getAllByText(/Horas sin presupuesto/)).toHaveLength(1);
    hooks.consultarHoras.mockResolvedValue(resumen(4.75, 0));

    fireEvent.click(within(lista).getByRole("button", { name: NUMERO_2 }));

    expect(await screen.findByText(`Horas del presupuesto ${NUMERO_2}: 4,75 h`)).toBeDefined();
    expect(screen.getAllByText(/Horas sin presupuesto/)).toHaveLength(1);
  });

  it("al pulsar un presupuesto pide sus horas en el mismo mes, con cliente y presupuesto", async () => {
    render(<ResumenTareasView />);
    elegirCliente();
    const lista = await screen.findByRole("list", { name: "Presupuestos del cliente" });
    await screen.findByText("Horas imputadas: 12,5 h");
    hooks.consultarHoras.mockResolvedValue(detalle(4.75, 5));

    const boton = within(lista).getByRole("button", { name: NUMERO_2 });
    fireEvent.click(boton);

    expect(await screen.findByText(`Horas del presupuesto ${NUMERO_2}: 4,75 h`)).toBeDefined();
    expect(boton.getAttribute("aria-pressed")).toBe("true");
    const argumentos: unknown = hooks.consultarHoras.mock.calls[1]?.[0];
    expect(argumentos).toEqual({
      desde: "2026-11-01",
      hasta: "2026-11-30",
      cliente_id: ID_1,
      presupuesto_id: PRES_2,
    });
    expect(consultarHorasEntrada.safeParse(argumentos).success).toBe(true);
  });

  it("sin presupuestos muestra «Este cliente no tiene presupuestos.»", async () => {
    hooks.listarPresupuestos.mockResolvedValue(presupuestos());
    render(<ResumenTareasView />);
    elegirCliente();

    expect(await screen.findByText("Este cliente no tiene presupuestos.")).toBeDefined();
    expect(screen.queryByRole("list", { name: "Presupuestos del cliente" })).toBeNull();
  });

  it("si falla, muestra un mensaje genérico sin el texto del servidor", async () => {
    hooks.listarPresupuestos.mockRejectedValue(new Error("stack interno"));
    render(<ResumenTareasView />);
    elegirCliente();

    const alertas = await screen.findAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toContain(ERROR_PRESUPUESTOS);
    expect(document.body.textContent).not.toContain("interno");
  });

  it("si la respuesta es inesperada, muestra el mismo mensaje genérico", async () => {
    hooks.listarPresupuestos.mockResolvedValue({ structuredContent: { presupuestos: "no" } });
    render(<ResumenTareasView />);
    elegirCliente();

    const alertas = await screen.findAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toContain(ERROR_PRESUPUESTOS);
  });

  it("si falla la consulta de horas de un presupuesto, muestra el mensaje genérico de horas", async () => {
    render(<ResumenTareasView />);
    elegirCliente();
    const lista = await screen.findByRole("list", { name: "Presupuestos del cliente" });
    await screen.findByText("Horas imputadas: 12,5 h");
    hooks.consultarHoras.mockRejectedValue(new Error("detalle interno"));

    fireEvent.click(within(lista).getByRole("button", { name: NUMERO_1 }));

    const alertas = await screen.findAllByRole("alert");
    expect(alertas.map((a) => a.textContent)).toContain(ERROR_HORAS);
    expect(document.body.textContent).not.toContain("detalle interno");
  });
});
