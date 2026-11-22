// @vitest-environment jsdom
// Parte 4, prueba 6 del plan: «cambiar un filtro llama a listar_tareas con los argumentos correctos».
// mcp-use no publica utilidades de prueba para las vistas: se simulan useToolContext y useCallTool, el
// mismo módulo que importa el widget («mcp-use/react»).
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ListaTareasView from "../../../views/lista-tareas/view.tsx";
import type { TareaPublica } from "../../../views/lista-tareas/types.ts";

const { useToolContext, useCallTool } = vi.hoisted(() => ({
  useToolContext: vi.fn(),
  useCallTool: vi.fn(),
}));

// ThemeProvider simulado: deja una marca para comprobar que el widget se pinta dentro de él.
vi.mock("mcp-use/react", () => ({
  useToolContext,
  useCallTool,
  useModelContext: () => ({ add: () => Promise.resolve({ status: "synced" }) }),
  ThemeProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tema-del-host">{children}</div>
  ),
}));

const callTool = vi.fn();

function tarea(id: string, titulo: string): TareaPublica {
  return {
    id,
    titulo,
    descripcion: null,
    prioridad: "media",
    estado: "pendiente",
    fecha_limite: null,
    creada_en: "2026-11-22T10:00:00.000Z",
    actualizada_en: "2026-11-22T10:00:00.000Z",
  };
}

const INICIAL = {
  tareas: [tarea("3f2b8c1e-abcd-4abc-8abc-abcdefabcde1", "Comprar pan")],
  total: 1,
};

function contextoListo(toolInput: Record<string, unknown> = {}) {
  useToolContext.mockReturnValue({ status: "ready", toolInput, toolOutput: INICIAL });
}

function llamada(estado: { data?: unknown; error?: Error; isPending?: boolean } = {}) {
  useCallTool.mockReturnValue({
    callTool,
    data: estado.data,
    error: estado.error,
    isPending: estado.isPending ?? false,
  });
}

beforeEach(() => {
  callTool.mockResolvedValue({ structuredContent: INICIAL });
  contextoListo();
  llamada();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("prueba 6: cambiar un filtro llama a listar_tareas", () => {
  it("usa la herramienta listar_tareas", () => {
    render(<ListaTareasView />);

    expect(useCallTool).toHaveBeenCalledWith("listar_tareas");
  });

  it("muestra el resultado con el que se abrió el widget", () => {
    render(<ListaTareasView />);

    expect(screen.getByText("Comprar pan")).toBeDefined();
  });

  it("al elegir un estado llama con ese estado", () => {
    render(<ListaTareasView />);

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "completada" } });

    expect(callTool).toHaveBeenCalledTimes(1);
    expect(callTool).toHaveBeenCalledWith({ estado: "completada" });
  });

  it("conserva el filtro que ya traía la llamada inicial al cambiar el otro", () => {
    contextoListo({ estado: "pendiente" });
    render(<ListaTareasView />);

    fireEvent.change(screen.getByLabelText("Prioridad"), { target: { value: "alta" } });

    expect(callTool).toHaveBeenCalledWith({ estado: "pendiente", prioridad: "alta" });
  });

  it("al volver a «Todas» no envía ese filtro", () => {
    contextoListo({ estado: "pendiente", prioridad: "alta" });
    render(<ListaTareasView />);

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "" } });

    expect(callTool).toHaveBeenCalledWith({ prioridad: "alta" });
  });

  it("muestra el resultado de la última llamada cuando llega", () => {
    llamada({
      data: {
        structuredContent: {
          tareas: [tarea("3f2b8c1e-abcd-4abc-8abc-abcdefabcde2", "Archivar facturas")],
          total: 1,
        },
      },
    });
    render(<ListaTareasView />);

    expect(screen.getByText("Archivar facturas")).toBeDefined();
    expect(screen.queryByText("Comprar pan")).toBeNull();
  });
});

describe("estados del widget", () => {
  it("mientras llega el resultado muestra que está cargando", () => {
    useToolContext.mockReturnValue({
      status: "pending",
      toolInput: undefined,
      toolOutput: undefined,
    });
    render(<ListaTareasView />);

    expect(screen.getByText("Cargando tus tareas…")).toBeDefined();
  });

  it("si la herramienta falla muestra un mensaje genérico", () => {
    useToolContext.mockReturnValue({ status: "error", error: new Error("detalle interno") });
    render(<ListaTareasView />);

    expect(screen.getByText("No se pudieron cargar las tareas.")).toBeDefined();
    expect(screen.queryByText(/detalle interno/)).toBeNull();
  });

  it("si falla una actualización avisa sin mostrar el detalle y mantiene la lista", () => {
    llamada({ error: new Error("detalle interno") });
    render(<ListaTareasView />);

    expect(screen.getByText("No se pudo actualizar la lista. Inténtalo de nuevo.")).toBeDefined();
    expect(screen.queryByText(/detalle interno/)).toBeNull();
    expect(screen.getByText("Comprar pan")).toBeDefined();
  });
});

// Aviso R3-filter-result-desync (revisión de la PR B): si la actualización falla, los filtros vuelven a
// los que corresponden a la lista que se ve, para que la persona pueda volver a elegirlos.
describe("filtros tras una actualización fallida", () => {
  it("si la llamada falla, el filtro vuelve al valor anterior", async () => {
    contextoListo({ estado: "pendiente" });
    callTool.mockRejectedValue(new Error("detalle interno"));
    render(<ListaTareasView />);
    const estado = screen.getByLabelText<HTMLSelectElement>("Estado");

    fireEvent.change(estado, { target: { value: "completada" } });

    expect(callTool).toHaveBeenCalledWith({ estado: "completada" });
    await waitFor(() => {
      expect(estado.value).toBe("pendiente");
    });
  });

  it("si la llamada va bien, el filtro elegido se mantiene", async () => {
    render(<ListaTareasView />);
    const estado = screen.getByLabelText<HTMLSelectElement>("Estado");

    fireEvent.change(estado, { target: { value: "completada" } });

    await waitFor(() => {
      expect(callTool).toHaveBeenCalledTimes(1);
    });
    expect(estado.value).toBe("completada");
  });
});

// C8 (S10): «tema claro y oscuro correctos» y coherencia con el host. ThemeProvider aplica el tema y las
// variables de estilo del host; todos los estados del widget se pintan dentro de él.
describe("C8: tema del host", () => {
  it("pinta la lista dentro de ThemeProvider", () => {
    render(<ListaTareasView />);

    expect(within(screen.getByTestId("tema-del-host")).getByText("Comprar pan")).toBeDefined();
  });

  it("pinta también el estado de carga dentro de ThemeProvider", () => {
    useToolContext.mockReturnValue({
      status: "pending",
      toolInput: undefined,
      toolOutput: undefined,
    });
    render(<ListaTareasView />);

    expect(
      within(screen.getByTestId("tema-del-host")).getByText("Cargando tus tareas…"),
    ).toBeDefined();
  });
});
