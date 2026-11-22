// Parte 5, C0 (D-3): los errores de las herramientas siguen el contrato errorHerramienta. Un error del dominio
// conserva su código y su mensaje, que son textos fijos que dicen cómo resolverlo (criterio UX de la Parte 5);
// cualquier otro error se convierte en error_interno con un mensaje genérico (CLAUDE.md: «Errores hacia
// fuera: mensajes genéricos»). Nunca se repite el detalle original.
import { describe, expect, it } from "vitest";
import { DomainError } from "../../src/domain/errors.ts";
import { errorHerramienta } from "../../src/mcp/contracts.ts";
import { ToolFailure, toolError } from "../../src/mcp/tool-errors.ts";

const GENERICO = "Ha ocurrido un error. Inténtalo de nuevo más tarde.";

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
  ])("%s se convierte en error_interno con un mensaje genérico", (_caso, error) => {
    const resultado = toolError(error);

    expect(resultado.structuredContent).toEqual({ codigo: "error_interno", mensaje: GENERICO });
    expect(resultado.content).toEqual([{ type: "text", text: GENERICO }]);
    expect(JSON.stringify(resultado)).not.toMatch(/secreto|app\.tasks|fallo/);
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
