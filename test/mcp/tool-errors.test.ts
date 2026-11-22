// Parte 5, C0 (D-3): los errores de las herramientas siguen el contrato errorHerramienta. Un error del dominio
// conserva su código y su mensaje, que son textos fijos que dicen cómo resolverlo (criterio UX de la Parte 5);
// cualquier otro error se convierte en error_interno con un mensaje genérico (CLAUDE.md: «Errores hacia
// fuera: mensajes genéricos»). Nunca se repite el detalle original.
import { describe, expect, it } from "vitest";
import { DomainError } from "../../src/domain/errors.ts";
import { errorHerramienta } from "../../src/mcp/contracts.ts";
import { ToolFailure, toolError } from "../../src/mcp/tool-errors.ts";

const GENERICO = "Ha ocurrido un error. Inténtalo de nuevo más tarde.";
const REFERENCIA = "0000aaaa-bbbb-4ccc-8ddd-000000000001";

describe("C0: errores de las herramientas", () => {
  it("un error del dominio conserva su código y su mensaje", () => {
    const resultado = toolError(
      new DomainError("entrada_invalida", "El título debe tener entre 1 y 120 caracteres."),
    );

    expect(resultado.isError).toBe(true);
    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "entrada_invalida",
      mensaje: "El título debe tener entre 1 y 120 caracteres.",
    });
    expect(resultado.content).toEqual([
      { type: "text", text: "El título debe tener entre 1 y 120 caracteres." },
    ]);
  });

  it.each([
    ["un Error con detalle interno", new Error("relation app.tasks: password=secreto")],
    ["un valor que no es un Error", "fallo"],
    ["undefined", undefined],
  ])("%s se convierte en error_interno con un mensaje genérico y su referencia", (_caso, error) => {
    const resultado = toolError(error, {
      log: () => undefined,
      newCorrelationId: () => REFERENCIA,
    });

    const mensaje = `${GENERICO} Referencia: ${REFERENCIA}.`;
    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "error_interno",
      mensaje,
    });
    expect(resultado.content).toEqual([{ type: "text", text: mensaje }]);
    expect(JSON.stringify(resultado)).not.toMatch(/secreto|app\.tasks|fallo/);
  });
});

// Parte 6, C8 (S2.7): «Errores: mensaje genérico con identificador de correlación; detalle solo en el
// registro interno.» El registro interno lleva la misma referencia, el tipo de error y la traza, pero no el
// mensaje original, que puede contener datos (AUTH-007: sin secretos en los registros).
describe("C8: identificador de correlación de los errores internos", () => {
  it("la misma referencia va al mensaje y al registro interno, con la traza y sin el mensaje original", () => {
    const registros: Record<string, unknown>[] = [];

    const resultado = toolError(new Error("relation app.tasks: password=secreto"), {
      log: (entrada) => registros.push(entrada),
      newCorrelationId: () => REFERENCIA,
    });

    expect(resultado.structuredContent.mensaje).toContain(REFERENCIA);
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      nivel: "error",
      evento: "error_interno",
      correlacion: REFERENCIA,
      tipo: "Error",
    });
    expect(String(registros[0]?.traza)).toContain("tool-errors.test.ts");
    expect(JSON.stringify(registros)).not.toMatch(/secreto|app\.tasks/);
  });

  // Aviso A4 del verificador de la PR B: un mensaje con líneas que imitan marcos de la traza no se cuela.
  it("la traza registrada no incluye líneas del mensaje que imitan marcos", () => {
    const registros: Record<string, unknown>[] = [];

    toolError(new Error("x\n    at SECRETO (dato)"), {
      log: (entrada) => registros.push(entrada),
      newCorrelationId: () => REFERENCIA,
    });

    expect(JSON.stringify(registros)).not.toContain("SECRETO");
    expect(String(registros[0]?.traza)).toContain("tool-errors.test.ts");
  });

  it("por defecto cada error recibe una referencia distinta, con forma de UUID", () => {
    const silencio = { log: () => undefined };
    const primera = toolError(new Error("a"), silencio).structuredContent.mensaje;
    const segunda = toolError(new Error("b"), silencio).structuredContent.mensaje;

    const forma =
      /Referencia: ([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.$/;
    expect(primera).toMatch(forma);
    expect(segunda).toMatch(forma);
    expect(primera).not.toBe(segunda);
  });

  it("los errores del dominio y los fallos propios no llevan referencia ni se registran", () => {
    const registros: unknown[] = [];
    const deps = { log: (entrada: unknown) => registros.push(entrada) };

    toolError(new DomainError("no_encontrada", "No se encontró la tarea."), deps);
    toolError(new ToolFailure("confirmacion_requerida", "La confirmación ha caducado."), deps);

    expect(registros).toEqual([]);
  });
});

// C5: fallos propios de las herramientas que no son reglas del dominio (por ejemplo, un permiso de borrado
// que no vale). Llevan un código del contrato y un mensaje fijo que dice qué hacer.
describe("C5: fallos propios de las herramientas", () => {
  it("un ToolFailure conserva su código del contrato y su mensaje", () => {
    const resultado = toolError(
      new ToolFailure("confirmacion_requerida", "La confirmación ha caducado o no es válida."),
    );

    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "confirmacion_requerida",
      mensaje: "La confirmación ha caducado o no es válida.",
    });
  });
});
