// @vitest-environment jsdom
// Parte 12, D13 y prueba 11 del plan: «"Mi trabajo" permite [...] crear y empezar una nueva». Formulario corto
// con cliente buscable, subcliente, presupuesto de la lista del cliente, proyecto y bloque, y la opción Crear
// y empezar. Los argumentos de cada llamada se validan con los esquemas reales del servidor.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarClientesEntrada,
  crearTareaEntrada,
  listarPresupuestosEntrada,
} from "../../../src/mcp/contracts.ts";
import { iniciarTareaEntrada } from "../../../src/mcp/session-contracts.ts";
import MiTrabajoView from "../../../views/mi-trabajo/view.tsx";
import {
  ID_CLIENTE,
  ID_PRESUPUESTO,
  ID_PROYECTO,
  ID_SESION_1,
  ID_SESION_2,
  ID_TAREA_A,
  ID_TAREA_B,
  ID_TAREA_C,
  contextoListo,
  cronometro,
  herramienta,
  hooks,
  prepararLlamadas,
  salida,
} from "./harness.tsx";

vi.mock("mcp-use/react", async () => {
  const { hooks: simulados } = await import("./harness.tsx");
  return {
    useToolContext: simulados.useToolContext,
    useCallTool: simulados.useCallTool,
    ThemeProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

const ID_NUEVA = "bb2b8c1e-abcd-4abc-8abc-abcdefabcd01";

async function vaciar() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function tareaCreada() {
  return { structuredContent: { tarea: { id: ID_NUEVA } } };
}

function abrirFormulario() {
  fireEvent.click(screen.getByRole("button", { name: "Nueva tarea" }));
}

const FECHA = "2026-12-01";

function escribirTitulo(titulo: string) {
  fireEvent.change(screen.getByLabelText(/^Título */), { target: { value: titulo } });
}

// Los tres campos obligatorios (título, prioridad y fecha límite): la prioridad viene marcada en «Media».
function rellenar(titulo: string) {
  escribirTitulo(titulo);
  fireEvent.change(screen.getByLabelText("Fecha límite *"), { target: { value: FECHA } });
}

beforeEach(() => {
  hooks.herramientas.clear();
  herramienta("crear_tarea").mockResolvedValue(tareaCreada());
  herramienta("iniciar_tarea").mockResolvedValue({ structuredContent: {} });
  herramienta("mi_trabajo").mockResolvedValue({ structuredContent: salida() });
  prepararLlamadas();
  contextoListo(salida());
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("formulario Nueva tarea", () => {
  it("se abre con un botón y recuerda que la descripción no lleva datos de terceros (D1)", () => {
    render(<MiTrabajoView />);
    expect(screen.queryByRole("form", { name: "Nueva tarea" })).toBeNull();

    abrirFormulario();

    expect(screen.getByRole("form", { name: "Nueva tarea" })).toBeDefined();
    expect(screen.getByText(/No incluyas datos personales de otras personas/)).toBeDefined();
  });

  it("sin título no se puede crear ni crear y empezar", () => {
    render(<MiTrabajoView />);
    abrirFormulario();

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Crear" }).disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Crear y empezar" }).disabled,
    ).toBe(true);
  });

  it("sin fecha límite no se puede crear ni crear y empezar, aunque haya título", () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    escribirTitulo("Instalar impresora");

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Crear" }).disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Crear y empezar" }).disabled,
    ).toBe(true);
  });

  it("marca como obligatorios el título, la prioridad y la fecha límite; el resto no", () => {
    render(<MiTrabajoView />);
    abrirFormulario();

    expect(screen.getByLabelText(/^Título */)).toBeDefined();
    expect(screen.getByRole("group", { name: "Prioridad *" })).toBeDefined();
    expect(screen.getByLabelText("Fecha límite *")).toBeDefined();
    expect(screen.getByLabelText(/^Descripción/)).toBeDefined();
    expect(screen.getByLabelText("Cliente")).toBeDefined();
  });

  it("envía la prioridad elegida y la descripción cuando se rellenan", async () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Instalar impresora");
    fireEvent.click(screen.getByRole("radio", { name: "Alta" }));
    fireEvent.change(screen.getByLabelText(/^Descripción/), { target: { value: "Planta 2" } });

    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await vaciar();

    const creada = herramienta("crear_tarea").mock.calls[0]?.[0] as unknown;
    expect(crearTareaEntrada.parse(creada)).toEqual({
      titulo: "Instalar impresora",
      prioridad: "alta",
      fecha_limite: FECHA,
      descripcion: "Planta 2",
    });
  });

  it("Crear solo llama a crear_tarea y vuelve a pedir mi_trabajo", async () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("  Instalar impresora  ");

    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await vaciar();

    expect(herramienta("crear_tarea")).toHaveBeenCalledExactlyOnceWith({
      titulo: "Instalar impresora",
      prioridad: "media",
      fecha_limite: FECHA,
    });
    expect(herramienta("iniciar_tarea")).not.toHaveBeenCalled();
    expect(herramienta("mi_trabajo")).toHaveBeenCalledWith({});
  });

  it("Crear y empezar crea la tarea y empieza la que acaba de crear, con un solo clic", async () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Instalar impresora");

    fireEvent.click(screen.getByRole("button", { name: "Crear y empezar" }));
    await vaciar();

    expect(herramienta("crear_tarea")).toHaveBeenCalledExactlyOnceWith({
      titulo: "Instalar impresora",
      prioridad: "media",
      fecha_limite: FECHA,
    });
    expect(herramienta("iniciar_tarea")).toHaveBeenCalledExactlyOnceWith({ tarea_id: ID_NUEVA });
    expect(herramienta("mi_trabajo")).toHaveBeenCalledWith({});
    expect(screen.queryByRole("form", { name: "Nueva tarea" })).toBeNull();
  });

  it("con dos tareas en marcha, Crear y empezar queda desactivado y Crear sigue disponible", () => {
    contextoListo(
      salida({
        cronometros: [
          cronometro(ID_SESION_1, ID_TAREA_A, "Revisión de red", "2026-11-26T09:00:00.000Z"),
          cronometro(ID_SESION_2, ID_TAREA_B, "Migración de correo", "2026-11-26T09:30:00.000Z"),
        ],
        tareas: [
          { id: ID_TAREA_C, titulo: "Incidencia impresora", cliente_id: null, empezada: false },
        ],
        tareas_total: 1,
      }),
    );
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Otra");

    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Crear y empezar" }).disabled,
    ).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Crear" }).disabled).toBe(false);
  });

  it("si crear falla, muestra el error y no llama a iniciar_tarea", async () => {
    herramienta("crear_tarea").mockRejectedValue(new Error("boom interno"));
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Instalar impresora");

    fireEvent.click(screen.getByRole("button", { name: "Crear y empezar" }));
    await vaciar();

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo crear la tarea. Revisa los datos e inténtalo de nuevo.",
    );
    expect(herramienta("iniciar_tarea")).not.toHaveBeenCalled();
  });

  it("si la tarea se crea pero no empieza, lo dice y vuelve a pedir mi_trabajo", async () => {
    herramienta("iniciar_tarea").mockRejectedValue(new Error("boom interno"));
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Instalar impresora");

    fireEvent.click(screen.getByRole("button", { name: "Crear y empezar" }));
    await vaciar();

    expect(screen.getByRole("alert").textContent).toBe(
      "La tarea se creó, pero no se pudo empezar. Pulsa Empezar en la lista.",
    );
    expect(herramienta("mi_trabajo")).toHaveBeenCalledWith({});
  });
});

describe("vínculos con el catálogo", () => {
  function conClienteElegido() {
    herramienta("buscar_clientes").mockResolvedValue({
      structuredContent: {
        status: "varias",
        clientes: [
          { id: ID_CLIENTE, nombre: "<b>Acme</b> S.L.", activo: true },
          { id: "7c2b8c1e-abcd-4abc-8abc-abcdefabcd02", nombre: "Acero Norte", activo: true },
        ],
        truncated: false,
      },
    });
    herramienta("listar_presupuestos").mockResolvedValue({
      structuredContent: {
        presupuestos: [
          {
            id: ID_PRESUPUESTO,
            numero: "PRE-041",
            cliente_id: ID_CLIENTE,
            proyecto_id: ID_PROYECTO,
            estado: "abierto",
            activo: true,
          },
        ],
        total: 1,
      },
    });
  }

  it("busca clientes con buscar_clientes y muestra los nombres como texto", async () => {
    conClienteElegido();
    render(<MiTrabajoView />);
    abrirFormulario();

    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "ac" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar cliente" }));
    await vaciar();

    const consulta = herramienta("buscar_clientes").mock.calls[0]?.[0] as unknown;
    expect(buscarClientesEntrada.parse(consulta)).toEqual({ consulta: "ac" });
    expect(screen.getByRole("option", { name: "<b>Acme</b> S.L." })).toBeDefined();
    expect(document.querySelector("b")).toBeNull();
  });

  it("al elegir cliente pide sus presupuestos y los ofrece; crea con los vínculos elegidos", async () => {
    conClienteElegido();
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Revisión de red");
    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "ac" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar cliente" }));
    await vaciar();

    fireEvent.change(screen.getByLabelText("Clientes encontrados"), {
      target: { value: ID_CLIENTE },
    });
    await vaciar();
    const peticion = herramienta("listar_presupuestos").mock.calls[0]?.[0] as unknown;
    expect(listarPresupuestosEntrada.parse(peticion)).toEqual({ cliente_id: ID_CLIENTE });

    fireEvent.change(screen.getByLabelText("Presupuesto"), { target: { value: ID_PRESUPUESTO } });
    fireEvent.click(screen.getByRole("button", { name: "Crear y empezar" }));
    await vaciar();

    const creada = herramienta("crear_tarea").mock.calls[0]?.[0] as unknown;
    expect(crearTareaEntrada.parse(creada)).toEqual({
      titulo: "Revisión de red",
      prioridad: "media",
      fecha_limite: FECHA,
      cliente_id: ID_CLIENTE,
      presupuesto_id: ID_PRESUPUESTO,
      proyecto_id: ID_PROYECTO,
    });
    const iniciada = herramienta("iniciar_tarea").mock.calls[0]?.[0] as unknown;
    expect(iniciarTareaEntrada.parse(iniciada)).toEqual({ tarea_id: ID_NUEVA });
  });

  it("admite subcliente, proyecto y bloque por identificador y los envía", async () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Soporte");
    const sub = "cc2b8c1e-abcd-4abc-8abc-abcdefabcd01";
    const bloque = "dd2b8c1e-abcd-4abc-8abc-abcdefabcd01";
    fireEvent.change(screen.getByLabelText("Subcliente (identificador)"), {
      target: { value: sub },
    });
    fireEvent.change(screen.getByLabelText("Bloque (identificador)"), {
      target: { value: bloque },
    });

    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    await vaciar();

    const creada = herramienta("crear_tarea").mock.calls[0]?.[0] as unknown;
    expect(crearTareaEntrada.parse(creada)).toEqual({
      titulo: "Soporte",
      prioridad: "media",
      fecha_limite: FECHA,
      subcliente_id: sub,
      bloque_id: bloque,
    });
  });

  it("un identificador mal escrito se avisa al momento y no se llama a ninguna herramienta", () => {
    render(<MiTrabajoView />);
    abrirFormulario();
    rellenar("Soporte");
    fireEvent.change(screen.getByLabelText("Subcliente (identificador)"), {
      target: { value: "no-es-un-id" },
    });

    expect(screen.getByText("El identificador no es válido.")).toBeDefined();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Crear" }).disabled).toBe(true);
    expect(herramienta("crear_tarea")).not.toHaveBeenCalled();
  });

  it("si no hay clientes que coincidan, lo dice", async () => {
    herramienta("buscar_clientes").mockResolvedValue({ structuredContent: { status: "ninguna" } });
    render(<MiTrabajoView />);
    abrirFormulario();

    fireEvent.change(screen.getByLabelText("Cliente"), { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar cliente" }));
    await vaciar();

    expect(screen.getByText("No hay clientes con ese nombre.")).toBeDefined();
  });
});
