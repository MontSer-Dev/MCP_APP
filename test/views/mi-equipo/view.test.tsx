// @vitest-environment jsdom
// Parte 12, D14 y prueba 11 del plan: «"Mi equipo" no ofrece ninguna acción de escritura». Totales de la
// semana del equipo, horas por técnico (con alias) y por cliente, horas sin presupuesto y avisos de
// cronómetros abiertos más de 10 horas. Solo usa mi_equipo, que es de lectura.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  miEquipoEntrada,
  miEquipoSalida,
  type MiEquipoSalida,
} from "../../../src/mcp/hours-contracts.ts";
import MiEquipoView from "../../../views/mi-equipo/view.tsx";

const hooks = vi.hoisted(() => ({
  useToolContext: vi.fn(),
  useCallTool: vi.fn(),
  callTool: vi.fn(),
  pedirAlModelo: vi.fn(),
}));

vi.mock("mcp-use/react", () => ({
  useToolContext: hooks.useToolContext,
  useCallTool: hooks.useCallTool,
  useSendFollowUp: () => hooks.pedirAlModelo,
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const ID_CLIENTE_1 = "7c2b8c1e-abcd-4abc-8abc-abcdefabcd01";
const ID_TAREA = "3f2b8c1e-abcd-4abc-8abc-abcdefabcde1";

function salida(parcial: Record<string, unknown> = {}): MiEquipoSalida {
  return miEquipoSalida.parse({
    desde: "2026-11-23",
    hasta: "2026-11-29",
    total_horas_imputadas: 112.5,
    por_alias: [
      { alias: "TEC-0003", horas_imputadas: 38 },
      { alias: "TEC-0007", horas_imputadas: 36.5 },
      { alias: "TEC-0012", horas_imputadas: 38 },
    ],
    por_cliente: [
      { cliente_id: ID_CLIENTE_1, cliente_nombre: "Kiwa Demo S.L.", horas_imputadas: 100.5 },
      { cliente_id: null, cliente_nombre: null, horas_imputadas: 12 },
    ],
    horas_sin_presupuesto: 6,
    avisos_mas_de_10h: [
      {
        alias: "TEC-0012",
        tarea_id: ID_TAREA,
        tarea_titulo: "Guardia nocturna",
        contenido_sospechoso: false,
        horas_abierta: 11.25,
      },
    ],
    ...parcial,
  });
}

function contextoListo(datos: MiEquipoSalida) {
  hooks.useToolContext.mockReturnValue({ status: "ready", toolInput: {}, toolOutput: datos });
}

beforeEach(() => {
  hooks.pedirAlModelo.mockResolvedValue(undefined);
  hooks.callTool.mockResolvedValue({ structuredContent: salida() });
  hooks.useCallTool.mockImplementation(() => ({
    callTool: hooks.callTool,
    data: undefined,
    error: undefined,
    isPending: false,
  }));
  contextoListo(salida());
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("contenido de la semana", () => {
  it("muestra el total del equipo y el rango de la semana", () => {
    render(<MiEquipoView />);

    expect(screen.getByText(/Semana del 2026-11-23 al 2026-11-29/)).toBeDefined();
    expect(screen.getByText(/Total del equipo: 112,5 h/)).toBeDefined();
  });

  it("muestra las horas por técnico con su alias", () => {
    render(<MiEquipoView />);

    const lista = screen.getByRole("list", { name: "Horas por técnico" });
    expect(lista.textContent).toContain("TEC-0003");
    expect(lista.textContent).toContain("38 h");
    expect(lista.textContent).toContain("TEC-0007");
    expect(lista.textContent).toContain("36,5 h");
  });

  it("muestra las horas por cliente, con «Sin cliente» para las que no tienen", () => {
    render(<MiEquipoView />);

    const lista = screen.getByRole("list", { name: "Horas por cliente" });
    expect(lista.textContent).toContain("Kiwa Demo S.L.");
    expect(lista.textContent).not.toContain(ID_CLIENTE_1);
    expect(lista.textContent).toContain("100,5 h");
    expect(lista.textContent).toContain("Sin cliente");
  });

  it("si el nombre del cliente no se pudo resolver, muestra el identificador en su lugar", () => {
    contextoListo(
      salida({
        por_cliente: [{ cliente_id: ID_CLIENTE_1, cliente_nombre: null, horas_imputadas: 4 }],
      }),
    );
    render(<MiEquipoView />);

    expect(screen.getByRole("list", { name: "Horas por cliente" }).textContent).toContain(
      ID_CLIENTE_1,
    );
  });

  it("el nombre de un cliente con HTML se muestra como texto y no crea elementos", () => {
    contextoListo(
      salida({
        por_cliente: [
          { cliente_id: ID_CLIENTE_1, cliente_nombre: "<b>Acme</b>", horas_imputadas: 4 },
        ],
      }),
    );
    const { container } = render(<MiEquipoView />);

    expect(screen.getByRole("list", { name: "Horas por cliente" }).textContent).toContain(
      "<b>Acme</b>",
    );
    expect(container.querySelector("b")).toBeNull();
  });

  it("muestra las horas sin presupuesto", () => {
    render(<MiEquipoView />);

    expect(screen.getByText(/Horas sin presupuesto: 6 h/)).toBeDefined();
  });

  it("avisa de los cronómetros abiertos más de 10 horas, con icono y texto", () => {
    render(<MiEquipoView />);

    expect(
      screen.getByText(/⚠ Cronómetro abierto más de 10 h: TEC-0012 \(11,25 h\)/),
    ).toBeDefined();
  });

  it("el aviso dice de qué tarea se trata, con su título como texto", () => {
    contextoListo(
      salida({
        avisos_mas_de_10h: [
          {
            alias: "TEC-0012",
            tarea_id: ID_TAREA,
            tarea_titulo: "<img src=x onerror=alert(1)>",
            contenido_sospechoso: true,
            horas_abierta: 11.25,
          },
        ],
      }),
    );
    const { container } = render(<MiEquipoView />);

    const aviso = container.querySelector(".me-alerta");
    expect(aviso?.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(aviso?.textContent).toContain("Contenido sospechoso");
    expect(container.querySelector("img")).toBeNull();
  });

  it("sin título (tarea no encontrada) el aviso sale sin él", () => {
    contextoListo(
      salida({
        avisos_mas_de_10h: [
          {
            alias: "TEC-0012",
            tarea_id: ID_TAREA,
            tarea_titulo: null,
            contenido_sospechoso: false,
            horas_abierta: 11.25,
          },
        ],
      }),
    );
    const { container } = render(<MiEquipoView />);

    expect(container.querySelector(".me-alerta")?.textContent).not.toContain("—");
  });

  it("sin avisos no inventa ninguno", () => {
    contextoListo(salida({ avisos_mas_de_10h: [] }));
    render(<MiEquipoView />);

    expect(screen.queryByText(/Cronómetro abierto/)).toBeNull();
  });

  it("un alias con HTML se muestra como texto", () => {
    contextoListo(
      salida({
        por_alias: [{ alias: "TEC-<img/src=x/onerror=alert(1)>", horas_imputadas: 1 }],
        avisos_mas_de_10h: [],
      }),
    );
    const { container } = render(<MiEquipoView />);

    expect(screen.getByText("TEC-<img/src=x/onerror=alert(1)>")).toBeDefined();
    expect(container.querySelector("img, script, [onerror]")).toBeNull();
  });

  it("mientras carga y si falla, avisa sin detalle", () => {
    hooks.useToolContext.mockReturnValue({ status: "pending" });
    const { unmount } = render(<MiEquipoView />);
    expect(screen.getByText(/Cargando/)).toBeDefined();
    unmount();

    hooks.useToolContext.mockReturnValue({ status: "error" });
    render(<MiEquipoView />);
    expect(screen.getByText("No se pudo cargar el resumen del equipo.")).toBeDefined();
  });
});

describe("cambiar de semana", () => {
  it("la semana anterior pide mi_equipo con el lunes anterior", async () => {
    render(<MiEquipoView />);

    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(hooks.callTool).toHaveBeenCalledExactlyOnceWith({ lunes: "2026-11-16" });
    expect(miEquipoEntrada.parse(hooks.callTool.mock.calls[0]?.[0])).toEqual({
      lunes: "2026-11-16",
    });
  });

  it("la semana siguiente pide mi_equipo con el lunes siguiente, también al cambiar de mes y de año", async () => {
    contextoListo(salida({ desde: "2026-12-28", hasta: "2027-01-03" }));
    render(<MiEquipoView />);

    fireEvent.click(screen.getByRole("button", { name: "Semana siguiente" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(hooks.callTool).toHaveBeenCalledExactlyOnceWith({ lunes: "2027-01-04" });
  });

  it("muestra el resultado de la última llamada", () => {
    hooks.useCallTool.mockImplementation(() => ({
      callTool: hooks.callTool,
      data: {
        structuredContent: salida({
          desde: "2026-11-16",
          hasta: "2026-11-22",
          horas_sin_presupuesto: 1,
        }),
      },
      error: undefined,
      isPending: false,
    }));
    render(<MiEquipoView />);

    expect(screen.getByText(/Semana del 2026-11-16 al 2026-11-22/)).toBeDefined();
  });

  it("si falla, el aviso es genérico y no cambia lo que se ve", async () => {
    hooks.callTool.mockRejectedValue(new Error("detalle interno"));
    render(<MiEquipoView />);

    fireEvent.click(screen.getByRole("button", { name: "Semana anterior" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo cambiar de semana. Inténtalo de nuevo.",
    );
    expect(screen.getByText(/Semana del 2026-11-23 al 2026-11-29/)).toBeDefined();
  });
});

describe("solo lectura (D14, prueba 11)", () => {
  // Los controles son los de cambiar de semana y, por petición de la persona responsable, «Generar informe mensual»,
  // que NO llama a ninguna herramienta (solo envía un mensaje al chat). Ninguno es de escritura.
  it("los únicos controles son los de cambiar de semana y el de pedir el informe mensual", () => {
    const { container } = render(<MiEquipoView />);

    const botones = screen.getAllByRole("button").map((boton) => boton.textContent);
    expect(botones).toEqual(["Semana anterior", "Semana siguiente", "Generar informe mensual"]);
    expect(botones.join(" ")).not.toMatch(
      /crear|editar|borrar|eliminar|guardar|completar|empezar|parar/i,
    );
    expect(container.querySelector("form, input, textarea, select")).toBeNull();
  });

  it("solo usa la herramienta mi_equipo", () => {
    render(<MiEquipoView />);

    const nombres = hooks.useCallTool.mock.calls.map((llamada) => String(llamada[0]));
    expect(nombres.length).toBeGreaterThan(0);
    expect(new Set(nombres)).toEqual(new Set(["mi_equipo"]));
  });
});

// Pedido de la persona responsable: tras el resumen del equipo, un botón para pedir el informe mensual. «Mi equipo»
// sigue siendo de solo lectura: el botón NO llama a ninguna herramienta, envía un mensaje al chat como si lo
// escribiera la persona («Genera el informe mensual de noviembre de 2026.») y el modelo abre «Informe mensual».
describe("botón para pedir el informe mensual", () => {
  const botonInforme = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: "Generar informe mensual" });

  it("aparece después del resumen, de los avisos y del recordatorio de solo lectura", () => {
    render(<MiEquipoView />);

    const boton = botonInforme();
    const aviso = screen.getByText(/Solo lectura. Si ves un error/);
    expect(aviso.compareDocumentPosition(boton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      screen.getByRole("list", { name: "Horas por cliente" }).compareDocumentPosition(boton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("pide al chat el informe del mes de la semana que se ve, con un texto fijo", async () => {
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
    });

    expect(hooks.pedirAlModelo).toHaveBeenCalledExactlyOnceWith({
      prompt: "Genera el informe mensual de noviembre de 2026.",
    });
  });

  it("usa el mes del lunes de la semana mostrada", async () => {
    contextoListo(salida({ desde: "2026-12-07", hasta: "2026-12-13" }));
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
    });

    expect(hooks.pedirAlModelo).toHaveBeenCalledWith({
      prompt: "Genera el informe mensual de diciembre de 2026.",
    });
  });

  it("no llama a ninguna herramienta: sigue siendo de solo lectura", async () => {
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
    });

    expect(hooks.callTool).not.toHaveBeenCalled();
  });

  it("si el cliente rechaza el mensaje, dice cómo pedirlo escribiéndolo", async () => {
    hooks.pedirAlModelo.mockRejectedValue(new Error("detalle interno del host"));
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo pedir el informe. Escribe en el chat: «Genera el informe mensual de noviembre de 2026.»",
    );
    expect(document.body.textContent).not.toContain("detalle interno");
  });

  const AVISO_INTRO = "He escrito la petición en el chat. Si no se ha enviado sola, pulsa Intro.";

  it("no muestra el aviso de Intro antes de pulsar el botón", () => {
    render(<MiEquipoView />);

    expect(screen.queryByText(AVISO_INTRO)).toBeNull();
  });

  it("tras pedirlo con éxito, avisa de que hay que pulsar Intro si no se ha enviado sola", async () => {
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const aviso = screen.getByText(AVISO_INTRO);
    expect(aviso.getAttribute("role")).toBe("status");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("si el cliente rechaza el mensaje, no muestra el aviso de Intro", async () => {
    hooks.pedirAlModelo.mockRejectedValue(new Error("rechazado"));
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByText(AVISO_INTRO)).toBeNull();
  });

  it("mientras se envía, el botón está desactivado para no pedirlo dos veces", () => {
    hooks.pedirAlModelo.mockReturnValue(new Promise(() => undefined));
    render(<MiEquipoView />);

    fireEvent.click(botonInforme());

    expect(botonInforme().disabled).toBe(true);
  });
});
