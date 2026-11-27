// @vitest-environment jsdom
// Parte 13, T7 (S1, S5, S6.8): widget «Informe mensual». Generar llama a generar_informe con argumentos
// válidos según informeEntrada y muestra los totales; Descargar solo se habilita tras generar con los mismos
// filtros, llama a descargar_informe y pasa el archivo al host (downloadFile). Solo usa esas dos herramientas.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XLSX_MIME, informeEntrada } from "../../../src/mcp/report-contracts.ts";
import InformeMensualView from "../../../views/informe-mensual/view.tsx";
import {
  ARCHIVO_BASE64,
  ID_BLOQUE,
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
    ThemeProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});
vi.mock("../../../views/informe-mensual/download-file.ts", async () => {
  const { hooks: simulados } = await import("./harness.tsx");
  return { descargarArchivo: simulados.descargarArchivo };
});

async function pulsar(nombre: string) {
  fireEvent.click(screen.getByRole("button", { name: nombre }));
  await act(async () => {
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  prepararLlamadas();
  herramienta("generar_informe").mockResolvedValue(respuestaGenerar());
  herramienta("descargar_informe").mockResolvedValue(respuestaDescargar());
  hooks.descargarArchivo.mockResolvedValue({});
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

  it("pasa el archivo al host con el nombre y el tipo del servidor", async () => {
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(hooks.descargarArchivo).toHaveBeenCalledExactlyOnceWith({
      contents: [
        {
          type: "resource",
          resource: {
            uri: "file:///informe-2026-10.xlsx",
            mimeType: XLSX_MIME,
            blob: ARCHIVO_BASE64,
          },
        },
      ],
    });
    expect(screen.getByRole("status").textContent).toContain("El cliente aceptó la descarga");
  });

  it("si el host devuelve isError y el navegador tampoco puede guardar, avisa de que el cliente no permitió la descarga y no se rompe", async () => {
    Reflect.deleteProperty(URL, "createObjectURL");
    hooks.descargarArchivo.mockResolvedValue({ isError: true });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe("El cliente no permitió la descarga.");
    expect(botonDescargar().disabled).toBe(false);
  });

  it("si la descarga al host lanza y el navegador tampoco puede guardar, avisa igual y no se rompe", async () => {
    Reflect.deleteProperty(URL, "createObjectURL");
    hooks.descargarArchivo.mockRejectedValue(new Error("detalle interno del host"));
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe("El cliente no permitió la descarga.");
    expect(document.body.textContent).not.toContain("detalle interno");
  });

  it("un error de descargar_informe se muestra genérico y no llama al host", async () => {
    herramienta("descargar_informe").mockRejectedValue(new Error("detalle interno"));
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo descargar el informe. Inténtalo de nuevo.",
    );
    expect(hooks.descargarArchivo).not.toHaveBeenCalled();
  });

  it("sin archivo en _meta no llama al host y avisa", async () => {
    herramienta("descargar_informe").mockResolvedValue({ ...respuestaDescargar(), _meta: {} });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(hooks.descargarArchivo).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo descargar el informe. Inténtalo de nuevo.",
    );
  });

  it("si el nombre que manda el servidor no tiene la forma esperada, no se usa", async () => {
    herramienta("descargar_informe").mockResolvedValue({
      structuredContent: {
        nombre_archivo: "../../etc/passwd",
        tipo_mime: XLSX_MIME,
        tamano_bytes: 10,
      },
      _meta: { archivo_base64: ARCHIVO_BASE64 },
    });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(hooks.descargarArchivo).not.toHaveBeenCalled();
  });

  it.each([
    [
      "el mes",
      () => {
        escribir("Mes", "2026-09");
      },
    ],
    [
      "el ámbito",
      () => {
        escribir("Ámbito", "equipo");
      },
    ],
    [
      "el técnico",
      () => {
        escribir("Técnico (alias)", "TEC-0009");
      },
    ],
    [
      "el cliente",
      () => {
        escribir("Cliente (identificador)", ID_CLIENTE);
      },
    ],
    [
      "el bloque",
      () => {
        escribir("Bloque (identificador)", ID_BLOQUE);
      },
    ],
    [
      "el motivo",
      () => {
        escribir("Motivo (solo Dirección)", "Auditoría");
      },
    ],
  ])(
    "si cambia %s, Descargar queda deshabilitado hasta volver a generar",
    async (_nombre, cambiar) => {
      render(<InformeMensualView />);
      await pulsar("Generar informe");
      expect(botonDescargar().disabled).toBe(false);

      cambiar();

      expect(botonDescargar().disabled).toBe(true);
      await pulsar("Generar informe");
      expect(botonDescargar().disabled).toBe(false);
    },
  );

  it("mientras descarga, los botones se deshabilitan y un segundo clic no repite la descarga", async () => {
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
    expect(hooks.descargarArchivo).toHaveBeenCalledTimes(1);
  });

  it("no deja el archivo en pantalla ni en el DOM tras la descarga", async () => {
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(document.body.innerHTML).not.toContain(ARCHIVO_BASE64);
  });

  it("muestra el aviso fijo de que la descarga depende de la aplicación del usuario", () => {
    render(<InformeMensualView />);

    expect(
      screen.getByText(
        "La descarga depende de tu aplicación: si no se guarda, díselo a Administración.",
      ),
    ).toBeDefined();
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

// Claude Desktop no admite la petición ui/download-file (comprobado a mano: responde «denegado» sin ningún cuadro de
// diálogo). Si el host la rechaza, el widget prueba a guardar el archivo con el propio navegador (un enlace con el
// atributo download sobre un Blob). No se puede saber si el navegador lo guardó: el aviso lo dice con franqueza.
describe("descarga con el navegador cuando el host la rechaza", () => {
  let crearUrl: ReturnType<typeof vi.fn>;
  let revocarUrl: ReturnType<typeof vi.fn>;
  let clics: HTMLAnchorElement[];

  beforeEach(() => {
    crearUrl = vi.fn(() => "blob:http://localhost/prueba");
    revocarUrl = vi.fn();
    Object.assign(URL, { createObjectURL: crearUrl, revokeObjectURL: revocarUrl });
    clics = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clics.push(this);
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
    vi.restoreAllMocks();
  });

  it("si el host devuelve isError, guarda con un enlace de descarga con el nombre y el contenido del servidor", async () => {
    hooks.descargarArchivo.mockResolvedValue({ isError: true });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(clics).toHaveLength(1);
    expect(clics[0]?.download).toBe("informe-2026-10.xlsx");
    expect(clics[0]?.href).toBe("blob:http://localhost/prueba");
    const blob = (crearUrl.mock.calls as unknown as [Blob][])[0]?.[0];
    if (blob === undefined) throw new Error("no se creó el Blob");
    expect(blob.type).toBe(XLSX_MIME);
    expect(Buffer.from(await blob.arrayBuffer()).toString("base64")).toBe(ARCHIVO_BASE64);
  });

  it("avisa con franqueza: lo intentó con el navegador y no puede confirmar que se guardó", async () => {
    hooks.descargarArchivo.mockResolvedValue({ isError: true });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    const aviso = screen.getByRole("status").textContent;
    expect(aviso).toContain("navegador");
    expect(aviso).toContain("Si no aparece el archivo");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("si el host lanza, también prueba con el navegador y no filtra el detalle del fallo", async () => {
    hooks.descargarArchivo.mockRejectedValue(new Error("detalle interno del host"));
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(clics).toHaveLength(1);
    expect(document.body.textContent).not.toContain("detalle interno");
  });

  it("si el host acepta, no usa el navegador", async () => {
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(clics).toHaveLength(0);
    expect(crearUrl).not.toHaveBeenCalled();
  });

  it("el enlace temporal se libera y no queda en la página", async () => {
    hooks.descargarArchivo.mockResolvedValue({ isError: true });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    await vi.waitFor(
      () => {
        expect(revocarUrl).toHaveBeenCalledWith("blob:http://localhost/prueba");
      },
      {
        timeout: 3000,
      },
    );
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("si el navegador tampoco puede (sin createObjectURL), mantiene el aviso de que el cliente no permitió la descarga", async () => {
    Reflect.deleteProperty(URL, "createObjectURL");
    hooks.descargarArchivo.mockResolvedValue({ isError: true });
    render(<InformeMensualView />);
    await pulsar("Generar informe");

    await pulsar("Descargar Excel");

    expect(screen.getByRole("alert").textContent).toBe("El cliente no permitió la descarga.");
  });
});
