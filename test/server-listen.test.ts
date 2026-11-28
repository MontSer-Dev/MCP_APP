// Parte 6, C2 (S2.2): «En local, escucha solo en 127.0.0.1.» El host y el puerto validados (C1) se escriben
// de forma explícita en la configuración de MCPServer, que es lo que lee `mcp-use start` cuando no recibe
// --host ni HOST (auditoría H6; precedencia: argumento, HOST, config.host, 127.0.0.1).
import type { TaskServer } from "../src/mcp/tool-scopes.ts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { conToken, entornoOAuthDePrueba } from "./auth/protected-server.ts";
import { externalIPv4, postOverSocket } from "./characterization/mcp-use/harness.ts";

let server: TaskServer;

beforeAll(async () => {
  vi.stubEnv("HOST", undefined);
  vi.stubEnv("PORT", undefined);
  entornoOAuthDePrueba();
  vi.resetModules();
  server = (await import("../index.ts")).default;
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
});

afterAll(async () => {
  await server.close();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("interfaz de escucha del servidor de index.ts", () => {
  it("declara de forma explícita el host 127.0.0.1 y el puerto 3000", () => {
    expect(server.host).toBe("127.0.0.1");
    expect(server.port).toBe(3000);
  });

  it("escucha solo en 127.0.0.1: desde otra interfaz la conexión se rechaza", async () => {
    const externa = externalIPv4();
    expect(externa).toBeDefined();
    const { port } = await server.listen(0);

    expect(await postOverSocket("127.0.0.1", port, conToken())).toMatchObject({ status: 200 });
    expect(await postOverSocket(externa ?? "", port, conToken())).toEqual({
      error: "ECONNREFUSED",
    });
  });
});
