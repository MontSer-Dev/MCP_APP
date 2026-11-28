// @vitest-environment jsdom
// Parte 13, T7 (S1, S5, S6.8): widget «Informe mensual». Generar llama a generar_informe con argumentos
// válidos según informeEntrada y muestra los totales; Descargar solo se habilita tras generar con los mismos
// filtros, llama a descargar_informe y muestra un enlace de un solo uso con cuenta atrás (no descarga nada). Solo usa esas dos herramientas.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { informeEntrada } from "../../../src/mcp/report-contracts.ts";
import InformeMensualView from "../../../views/informe-mensual/view.tsx";
import {
  ENLACE,
  ENLACE_2,
  ID_BLOQUE,
  TOKEN,
  ID_CLIENTE,
  herramienta,
  herramientasLlamadas,
  hooks,
  prepararLlamadas,
  respuestaDescargar,
  respuestaGenerar,
} from "./harness.tsx";

// Los simulados se construyen con import dinámico: vi.mock se eleva por encima de los import estáticos.
vi.mock("mcp-use/react", async () => {
  const { hooks: simulados } = await import("./harness.tsx");
  return {
    useCallTool: simulados.useCallTool,
    useOpenExternal: simulados.useOpenExternal,
    ThemeProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

async function pulsar(nombre: string) {
  fireEvent.click(screen.getByRole("button", { name: nombre }));
  await act(async () => {
    await Promise.resolve();
  });
}

// Avanza los temporizadores falsos dentro de act para que React pinte la cuenta atrás.
async function avanzar(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
  });
}

function campo(etiqueta: string | RegExp): HTMLInputElement | HTMLSelectElement {
  return screen.getByLabelText(etiqueta);
}

function escribir(etiqueta: string | RegExp, valor: string) {
  fireEvent.change(campo(etiqueta), { target: { value: valor } });
}

function botonDescargar(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Descargar Excel" });
}

function botonGenerar(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Generar informe" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  prepararLlamadas();
  hooks.abrirExterno.mockResolvedValue(undefined);
  hooks.useOpenExternal.mockReturnValue(hooks.abrirExterno);
  herramienta("generar_informe").mockResolvedValue(respuestaGenerar());
  herramienta("descargar_informe").mockResolvedValue(respuestaDescargar());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  hooks.herramientas.clear();
});

describe("selector de mes", () => {
  it("por defecto propone el mes anterior al actual (hora de Madrid)", () => {
    render(<InformeMensualView />);

    expect(campo("Mes").value).toBe("2026-10");
  });

  it("en enero propone diciembre del año anterior", () => {
    vi.setSystemTime(new Date("2027-01-15T10:00:00Z"));
    render(<InformeMensualView />);

    expect(campo("Mes").value).toBe("2026-12");
  });

  it("usa la hora de Madrid: a las 23:30 UTC del 30 de noviembre ya es diciembre en Madrid", () => {
    vi.setSystemTime(new Date("2026-11-30T23:30:00Z"));
    render(<InformeMensualView />);

    expect(campo("Mes").value).toBe("2026-11");
  });
});

describe("generar", () => {
  it("llama a generar_informe solo con el mes cuando no hay filtros, válido según informeEntrada", async () => {
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    const llamada = herramienta("generar_informe").mock.calls[0]?.[0] as unknown;
    expect(herramienta("generar_informe")).toHaveBeenCalledTimes(1);
    expect(llamada).toEqual({ mes: "2026-10" });
    expect(informeEntrada.parse(llamada)).toEqual({ mes: "2026-10" });
  });

  it("envía los filtros rellenados, todos válidos según informeEntrada", async () => {
    render(<InformeMensualView />);
    escribir("Mes", "2026-09");
    escribir("Ámbito", "equipo");
    escribir("Técnico (alias)", "TEC-0007");
    escribir("Cliente (identificador)", ID_CLIENTE);
    escribir("Bloque (identificador)", ID_BLOQUE);
    escribir("Motivo (solo Dirección)", "  Revisión trimestral  ");

    await pulsar("Generar informe");

    const llamada = herramienta("generar_informe").mock.calls[0]?.[0] as unknown;
    expect(llamada).toEqual({
      mes: "2026-09",
      ambito: "equipo",
      tecnico: "TEC-0007",
      cliente_id: ID_CLIENTE,
      bloque_id: ID_BLOQUE,
      motivo: "Revisión trimestral",
    });
    expect(informeEntrada.safeParse(llamada).success).toBe(true);
  });

  it("sin motivo no envía el campo motivo, ni siquiera si solo hay espacios", async () => {
    render(<InformeMensualView />);
    escribir("Motivo (solo Dirección)", "   ");

    await pulsar("Generar informe");

    const llamada = herramienta("generar_informe").mock.calls[0]?.[0] as Record<string, unknown>;
    expect("motivo" in llamada).toBe(false);
  });

  it("«Mi informe» envía ambito propio; «Mi equipo», equipo; «Según mi rol» no envía ámbito", async () => {
    render(<InformeMensualView />);

    escribir("Ámbito", "propio");
    await pulsar("Generar informe");
    escribir("Ámbito", "equipo");
    await pulsar("Generar informe");
    escribir("Ámbito", "");
    await pulsar("Generar informe");

    const ambitos = herramienta("generar_informe").mock.calls.map(
      (llamada) => (llamada[0] as Record<string, unknown>).ambito,
    );
    expect(ambitos).toEqual(["propio", "equipo", undefined]);
  });

  it("muestra los totales", async () => {
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    const visibles = screen.getByRole("region", { name: "Totales del informe" });
    expect(visibles.textContent).toContain("Sesiones: 42");
    expect(visibles.textContent).toContain("Horas imputadas: 120,5 h");
    expect(visibles.textContent).toContain("Horas reales: 130 h");
    expect(visibles.textContent).toContain("Horas sin presupuesto: 6,25 h");
    expect(visibles.textContent).toContain("Ámbito aplicado: Mi informe");
    expect(screen.queryByText(/solo lleva el resumen/)).toBeNull();
  });

  it("avisa con claridad cuando el informe solo lleva el resumen (detalle false)", async () => {
    herramienta("generar_informe").mockResolvedValue(
      respuestaGenerar({ ambito: "resumen", detalle: false }),
    );
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    expect(screen.getByRole("status").textContent).toContain(
      "⚠ El informe solo lleva el resumen: el Registro va vacío. Indica un motivo para obtener el detalle.",
    );
  });

  it("explica el motivo de Dirección", () => {
    render(<InformeMensualView />);

    expect(
      screen.getByText(
        "Solo Dirección: sin motivo recibes solo el resumen; con motivo, el detalle, y queda registrado.",
      ),
    ).toBeDefined();
  });

  it("no deja generar con un filtro mal escrito y no llama al servidor", async () => {
    render(<InformeMensualView />);
    escribir("Técnico (alias)", "Juan Pérez");

    await pulsar("Generar informe");

    expect(herramienta("generar_informe")).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "Revisa los filtros: el alias es del tipo TEC-0001 y los identificadores, UUID.",
    );
  });

  it("mientras genera, los botones se deshabilitan y un segundo clic no envía otra petición", async () => {
    let resolver: (valor: unknown) => void = () => undefined;
    herramienta("generar_informe").mockReturnValue(
      new Promise((resolve) => {
        resolver = resolve;
      }),
    );
    render(<InformeMensualView />);

    fireEvent.click(botonGenerar());
    fireEvent.click(botonGenerar());
    await act(async () => {
      await Promise.resolve();
    });

    expect(herramienta("generar_informe")).toHaveBeenCalledTimes(1);
    expect(botonGenerar().disabled).toBe(true);
    expect(botonDescargar().disabled).toBe(true);

    await act(async () => {
      resolver(respuestaGenerar());
      await Promise.resolve();
    });
    expect(botonGenerar().disabled).toBe(false);
  });

  it("un error del servidor se muestra genérico, sin detalle interno", async () => {
    herramienta("generar_informe").mockRejectedValue(new Error("detalle interno: SELECT * FROM"));
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo generar el informe. Inténtalo de nuevo.",
    );
    expect(document.body.textContent).not.toContain("SELECT");
  });

  it("un error del contrato del servidor muestra su mensaje, que dice cómo resolverlo", async () => {
    herramienta("generar_informe").mockRejectedValue({
      result: {
        structuredContent: {
          codigo: "no_autorizado",
          mensaje: "No tienes permiso para este informe.",
        },
      },
    });
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    expect(screen.getByRole("alert").textContent).toBe("No tienes permiso para este informe.");
  });

  it("una respuesta que no tiene la forma de los totales no se muestra y avisa de forma genérica", async () => {
    herramienta("generar_informe").mockResolvedValue({ structuredContent: { otra: "cosa" } });
    render(<InformeMensualView />);

    await pulsar("Generar informe");

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo generar el informe. Inténtalo de nuevo.",
    );
    expect(botonDescargar().disabled).toBe(true);
  });
});

describe("descargar", () => {
  it("está deshabilitado hasta generar", () => {
    render(<InformeMensualView />);

    expect(botonDescargar().disabled).toBe(true);
  });

  it("tras generar se habilita y llama a descargar_informe con los mismos argumentos", async () => {
    render(<InformeMensualView />);
    escribir("Ámbito", "equipo");
    escribir("Técnico (alias)", "TEC-0003");
    await pulsar("Generar informe");
    expect(botonDescargar().disabled).toBe(false);

    await pulsar("Descargar Excel");

    const enviado = herramienta("descargar_informe").mock.calls[0]?.[0] as unknown;
    expect(herramienta("descargar_informe")).toHaveBeenCalledTimes(1);
    expect(enviado).toEqual(herramienta("generar_informe").mock.calls[0]?.[0]);
    expect(informeEntrada.safeParse(enviado).success).toBe(true);
  });

  it("un error de descargar_informe se muestra genérico y no muestra enlace", async () => {
    herramienta("descargar_informe").mockRejectedValue(new Error("detalle interno"));
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo descargar el informe. Inténtalo de nuevo.",
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.body.textContent).not.toContain("detalle interno");
  });

  it("mientras pide el enlace, los botones se deshabilitan y un segundo clic no repite la petición", async () => {
    let resolver: (valor: unknown) => void = () => undefined;
    herramienta("descargar_informe").mockReturnValue(
      new Promise((resolve) => {
        resolver = resolve;
      }),
    );
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    fireEvent.click(botonDescargar());
    fireEvent.click(botonDescargar());
    await act(async () => {
      await Promise.resolve();
    });

    expect(herramienta("descargar_informe")).toHaveBeenCalledTimes(1);
    expect(botonDescargar().disabled).toBe(true);
    expect(botonGenerar().disabled).toBe(true);

    await act(async () => {
      resolver(respuestaDescargar());
      await Promise.resolve();
    });
    expect(botonDescargar().disabled).toBe(false);
  });
});

describe("enlace de descarga", () => {
  async function conEnlace(respuesta: unknown = respuestaDescargar()) {
    herramienta("descargar_informe").mockResolvedValue(respuesta);
    render(<InformeMensualView />);
    await pulsar("Generar informe");
    await pulsar("Descargar Excel");
  }

  it("muestra un enlace con el href exacto, target _blank y rel noopener noreferrer", async () => {
    await conEnlace();

    const enlace = screen.getByRole("link", { name: "informe-2026-10.xlsx" });
    expect(enlace.getAttribute("href")).toBe(ENLACE);
    expect(enlace.getAttribute("target")).toBe("_blank");
    expect(enlace.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("al hacer clic pide al host abrir el enlace y no deja que el iframe navegue", async () => {
    await conEnlace();

    const enlace = screen.getByRole("link", { name: "informe-2026-10.xlsx" });
    const noCancelado = fireEvent.click(enlace);

    expect(hooks.abrirExterno).toHaveBeenCalledTimes(1);
    expect(hooks.abrirExterno).toHaveBeenCalledWith({ url: ENLACE });
    expect(noCancelado).toBe(false);
  });

  it("la caja del enlace pasa a naranja cuando quedan 10 segundos o menos", async () => {
    await conEnlace();
    const caja = () => screen.getByRole("region", { name: "Enlace de descarga" });
    expect(caja().className).not.toContain("im-enlace-pronto");

    await avanzar(49_000);
    expect(screen.getByText(/Caduca en 11 s/)).toBeDefined();
    expect(caja().className).not.toContain("im-enlace-pronto");

    await avanzar(1000);
    expect(screen.getByText(/Caduca en 10 s/)).toBeDefined();
    expect(caja().className).toContain("im-enlace-pronto");
  });

  it("no pide abrir nada hasta que la persona hace clic", async () => {
    await conEnlace();

    expect(hooks.abrirExterno).not.toHaveBeenCalled();
  });

  it("muestra la dirección en un elemento seleccionable <code> y la frase de copiar", async () => {
    await conEnlace();

    expect(screen.getByText("Si no se abre, copia esta dirección en tu navegador:")).toBeDefined();
    const codigo = document.querySelector("code");
    expect(codigo?.textContent).toBe(ENLACE);
  });

  it("muestra la frase fija de uso único y de inicio de sesión", async () => {
    await conEnlace();

    expect(
      screen.getByText(
        "El enlace solo funciona una vez y solo para quien lo pidió: se te pedirá iniciar sesión en el navegador.",
      ),
    ).toBeDefined();
  });

  it("no descarga nada por su cuenta: ni petición al host ni Blob ni enlace con download", async () => {
    const crear = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: crear }));
    const blob = vi.fn();
    vi.stubGlobal("Blob", blob);
    const peticiones = vi.spyOn(window.parent, "postMessage");

    await conEnlace();

    expect(crear).not.toHaveBeenCalled();
    expect(blob).not.toHaveBeenCalled();
    expect(
      peticiones.mock.calls.some((llamada) => JSON.stringify(llamada[0]).includes("download-file")),
    ).toBe(false);
    expect(document.querySelector("a[download]")).toBeNull();
    vi.unstubAllGlobals();
    peticiones.mockRestore();
  });

  it("no deja ningún base64 en el DOM", async () => {
    await conEnlace();

    expect(document.body.innerHTML).not.toContain("archivo_base64");
  });

  it("muestra la cuenta atrás desde caduca_en_s y baja cada segundo", async () => {
    await conEnlace();
    expect(screen.getByText(/Caduca en 60 s/)).toBeDefined();

    await avanzar(1000);
    expect(screen.getByText(/Caduca en 59 s/)).toBeDefined();

    await avanzar(9000);
    expect(screen.getByText(/Caduca en 50 s/)).toBeDefined();
  });

  it("al llegar a cero muestra que caducó y el enlace deja de mostrarse", async () => {
    await conEnlace();

    await avanzar(60_000);

    expect(
      screen.getByText("El enlace ha caducado. Vuelve a pulsar Descargar Excel."),
    ).toBeDefined();
    expect(screen.queryByRole("link")).toBeNull();
    expect(document.querySelector("code")).toBeNull();
  });

  it("limpia el temporizador al desmontar", async () => {
    await conEnlace();
    expect(vi.getTimerCount()).toBe(1);

    cleanup();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("un nuevo clic sustituye el enlace anterior y reinicia la cuenta atrás", async () => {
    await conEnlace();
    await avanzar(20_000);
    herramienta("descargar_informe").mockResolvedValue(
      respuestaDescargar({ enlace: ENLACE_2, caduca_en_s: 30 }),
    );

    await pulsar("Descargar Excel");

    const enlaces = screen.getAllByRole("link");
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]?.getAttribute("href")).toBe(ENLACE_2);
    expect(screen.getByText(/Caduca en 30 s/)).toBeDefined();
    expect(vi.getTimerCount()).toBe(1);
  });

  it("acepta http solo para localhost y 127.0.0.1", async () => {
    await conEnlace(respuestaDescargar({ enlace: "http://localhost:3000/descargas/" + TOKEN }));
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "http://localhost:3000/descargas/" + TOKEN,
    );
    cleanup();
    await conEnlace(respuestaDescargar({ enlace: "http://127.0.0.1/descargas/" + TOKEN }));
    expect(screen.getByRole("link").getAttribute("href")).toBe(
      "http://127.0.0.1/descargas/" + TOKEN,
    );
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["http a un host externo", "http://externo.example/descargas/" + TOKEN],
    ["usuario y clave", "https://usuario:clave@localhost/descargas/" + TOKEN],
    ["solo usuario", "https://usuario@localhost/descargas/" + TOKEN],
    ["ruta que no empieza por /descargas/", "https://localhost/otra/" + TOKEN],
    ["ruta que solo se parece", "https://localhost/descargas-x/" + TOKEN],
    ["enlace relativo", "/descargas/" + TOKEN],
    ["texto que no es una URL", "esto no es una url"],
    ["cadena vacía", ""],
  ])("un enlace inválido (%s) no pone href y avisa de forma genérica", async (_caso, enlace) => {
    await conEnlace(respuestaDescargar({ enlace }));

    expect(screen.queryByRole("link")).toBeNull();
    expect(document.querySelector("[href]")).toBeNull();
    expect(document.querySelector("code")).toBeNull();
    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo preparar la descarga. Inténtalo de nuevo.",
    );
  });

  it.each(["informe-2026-1.xlsx", "../informe-2026-10.xlsx", "informe-2026-10.xlsx\n", "<b>x</b>"])(
    "un nombre inválido (%j) no se muestra y avisa de forma genérica",
    async (nombre) => {
      await conEnlace(respuestaDescargar({ nombre }));

      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.getByRole("alert").textContent).toBe(
        "No se pudo preparar la descarga. Inténtalo de nuevo.",
      );
    },
  );

  it.each([
    ["sin enlace", { structuredContent: { nombre: "informe-2026-10.xlsx", caduca_en_s: 60 } }],
    ["caducidad no numérica", respuestaDescargar({ caduca_en_s: "60" })],
    ["caducidad fuera de 1..300", respuestaDescargar({ caduca_en_s: 301 })],
    ["caducidad cero", respuestaDescargar({ caduca_en_s: 0 })],
    ["caducidad no entera", respuestaDescargar({ caduca_en_s: 1.5 })],
    ["sin structuredContent", {}],
  ])("una respuesta con la forma equivocada (%s) avisa de forma genérica", async (_caso, r) => {
    await conEnlace(r);

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo preparar la descarga. Inténtalo de nuevo.",
    );
  });

  it("un nombre con HTML no crea elementos: se muestra como texto o no se muestra", async () => {
    await conEnlace(respuestaDescargar({ nombre: "<img src=x onerror=alert(1)>" }));

    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector("main script")).toBeNull();
  });
});

describe("texto no fiable", () => {
  it("un mensaje del servidor con HTML se muestra como texto, nunca como HTML", async () => {
    herramienta("descargar_informe").mockRejectedValue({
      result: {
        structuredContent: {
          codigo: "entrada_invalida",
          mensaje: "<script>alert(1)</script> Mes no válido",
        },
      },
    });
    const { container } = render(<InformeMensualView />);
    await pulsar("Generar informe");
    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe("<script>alert(1)</script> Mes no válido");
    expect(container.querySelector("script, img, [onerror]")).toBeNull();
  });

  it("una cadena del servidor donde se esperaba el ámbito se muestra como texto", async () => {
    herramienta("generar_informe").mockResolvedValue({
      structuredContent: {
        ...respuestaGenerar().structuredContent,
        ambito: "<img src=x onerror=alert(1)>",
      },
    });
    const { container } = render(<InformeMensualView />);

    await pulsar("Generar informe");

    expect(container.querySelector("img, script, [onerror]")).toBeNull();
    expect(screen.getByRole("region", { name: "Totales del informe" }).textContent).toContain(
      "<img src=x onerror=alert(1)>",
    );
  });
});

describe("solo las dos herramientas del informe", () => {
  it("solo usa generar_informe y descargar_informe, nunca otra herramienta de escritura", async () => {
    render(<InformeMensualView />);
    await pulsar("Generar informe");
    await pulsar("Descargar Excel");

    const declaradas = hooks.useCallTool.mock.calls.map((llamada) => String(llamada[0]));
    expect(new Set(declaradas)).toEqual(new Set(["generar_informe", "descargar_informe"]));
    expect(new Set(herramientasLlamadas())).toEqual(
      new Set(["generar_informe", "descargar_informe"]),
    );
  });
});
