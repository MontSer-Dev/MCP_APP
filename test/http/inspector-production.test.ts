// Parte 6, C10 (S2.9, reformulada según la auditoría H4): «Inspector desactivado con NODE_ENV=production.»
// H4 demostró que NODE_ENV no influye: el MCPServer nunca sirve el Inspector y lo monta la CLI
// (`mcp-use dev` por defecto; `mcp-use start` solo con --with-inspector). Por eso se fija lo que de verdad
// decide: el arranque de producción no lo monta, y el servidor de index.ts responde 404 en su ruta.
// Son guardias: el comportamiento ya era correcto y estas pruebas avisan si alguien lo cambia.
import { readFileSync } from "node:fs";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { send } from "../characterization/mcp-use/harness.ts";
import { entornoOAuthDePrueba } from "../auth/protected-server.ts";

const scripts = (
  JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
    scripts: Record<string, string>;
  }
).scripts;

let server: TaskServer;

beforeAll(async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.resetModules();
  entornoOAuthDePrueba();
  server = (await import("../../index.ts")).default;
  server.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Inspector en producción", () => {
  it("el script de arranque de producción es «mcp-use start» sin --with-inspector", () => {
    expect(scripts.start).toBe("mcp-use start");
  });

  it("ningún script monta el Inspector con --with-inspector", () => {
    expect(Object.values(scripts).filter((s) => s.includes("--with-inspector"))).toEqual([]);
  });

  it.each(["/mcp/inspector", "/mcp/inspector/"])(
    "el servidor de index.ts responde 404 en %s con NODE_ENV=production",
    async (path) => {
      const respuesta = await send(server, { method: "GET", path });

      expect(respuesta.status).toBe(404);
    },
  );
});
