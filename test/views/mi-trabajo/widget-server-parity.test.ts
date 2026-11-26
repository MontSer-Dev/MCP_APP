// Los widgets de la Parte 12 solo pueden importar de su carpeta (views-self-contained.test.ts), así que guardan
// copias de piezas del servidor. Esta prueba vigila que no se separen y que el widget hable con herramientas
// y vistas que existen de verdad: los códigos de error, el nombre de la vista de cada herramienta y los
// nombres de las herramientas que llama cada widget.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CODIGOS_DE_ERROR } from "../../../src/mcp/error-codes.ts";
import { MY_TEAM_VIEW } from "../../../src/mcp/tools/my-team.ts";
import { MY_WORK_VIEW } from "../../../src/mcp/tools/my-work.ts";
import { CODIGOS_DEL_CONTRATO } from "../../../views/mi-trabajo/tool-error-message.ts";

const VIEWS = new URL("../../../views/", import.meta.url);
const HERRAMIENTAS = new URL("../../../src/mcp/tools/", import.meta.url);

function codigoDeHerramientas(): string {
  return readdirSync(HERRAMIENTAS)
    .filter((fichero) => fichero.endsWith(".ts"))
    .map((fichero) => readFileSync(new URL(fichero, HERRAMIENTAS), "utf8"))
    .join("\n");
}

function herramientasQueLlama(widget: string): string[] {
  const carpeta = new URL(`${widget}/`, VIEWS);
  return readdirSync(carpeta)
    .filter((fichero) => /\.(ts|tsx)$/.test(fichero))
    .flatMap((fichero) =>
      [
        ...readFileSync(new URL(fichero, carpeta), "utf8").matchAll(
          /useCallTool\(\s*["']([^"']+)["']/g,
        ),
      ].map((m) => m[1] ?? ""),
    );
}

describe("los widgets de la Parte 12 y el servidor no se separan", () => {
  it("los códigos de error del widget son los del contrato", () => {
    expect([...CODIGOS_DEL_CONTRATO]).toEqual([...CODIGOS_DE_ERROR]);
  });

  it("cada herramienta abre la vista que tiene carpeta en views/", () => {
    expect(MY_WORK_VIEW).toBe("mi-trabajo");
    expect(MY_TEAM_VIEW).toBe("mi-equipo");
    for (const vista of [MY_WORK_VIEW, MY_TEAM_VIEW]) {
      expect(existsSync(new URL(`${vista}/view.tsx`, VIEWS)), vista).toBe(true);
    }
  });

  it.each(["mi-trabajo", "mi-equipo"])(
    "las herramientas que llama %s están registradas en el servidor",
    (widget) => {
      const servidor = codigoDeHerramientas();
      const llamadas = herramientasQueLlama(widget);

      expect(llamadas.length).toBeGreaterThan(0);
      for (const nombre of llamadas) {
        expect(servidor, nombre).toContain(`claimToolName(server, "${nombre}")`);
      }
    },
  );
});
