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

// Parte 8, C2: en producción el servidor exige PostgreSQL y https (production-config.ts). Valores sintéticos:
// esta prueba no toca la base ni verifica tokens, solo pide rutas que deben dar 404.
const PRODUCCION_SINTETICA = {
  NODE_ENV: "production",
  PERSISTENCE: "postgres",
  DB_HOST: "db",
  DB_PORT: "5432",
  DB_NAME: "mcp_app_test",
  APP_DB_USER: "test_app",
  APP_DB_PASSWORD: "sintetica-sin-uso",
  IDENTITY_DB_USER: "test_identity",
  IDENTITY_DB_PASSWORD: "sintetica-sin-uso",
  OAUTH_ISSUER: "https://issuer.invalid/realms/x",
  OAUTH_JWKS_URL: "https://issuer.invalid/realms/x/certs",
  MCP_RESOURCE_URL: "https://server.invalid/mcp",
  MCP_URL: "https://server.invalid",
  ALLOWED_ORIGINS: "https://server.invalid",
};

beforeAll(async () => {
  entornoOAuthDePrueba();
  for (const [clave, valor] of Object.entries(PRODUCCION_SINTETICA)) vi.stubEnv(clave, valor);
  vi.resetModules();
  server = (await import("../../index.ts")).default;
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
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
