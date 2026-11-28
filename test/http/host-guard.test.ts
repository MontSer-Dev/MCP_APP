// Parte 6, C4 (S2.4): «Abuso: Host no permitido -> rechazado.» Defensa frente al DNS rebinding (AM-09): la
// lista ALLOWED_HOSTS se escribe de forma explícita en `allowedHosts` de mcp-use, así que el Host se valida
// también cuando el servidor escucha en 0.0.0.0 (en un contenedor). Sin ella, en 0.0.0.0 mcp-use no
// comprueba el Host (auditoría H6).
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { postOverSocket } from "../characterization/mcp-use/harness.ts";
import { entornoOAuthDePrueba } from "../auth/protected-server.ts";

let server: TaskServer | undefined;

async function arrancar(host: string): Promise<number> {
  vi.stubEnv("HOST", host);
  vi.stubEnv("ALLOWED_HOSTS", undefined);
  vi.resetModules();
  entornoOAuthDePrueba();
  server = (await import("../../index.ts")).default;
  server.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  return (await server.listen(0)).port;
}

afterEach(async () => {
  await server?.close();
  server = undefined;
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("validación de la cabecera Host", () => {
  it.each(["127.0.0.1", "0.0.0.0"])(
    "escuchando en %s rechaza un Host ajeno con 403",
    async (host) => {
      const port = await arrancar(host);

      const respuesta = await postOverSocket("127.0.0.1", port, { host: "evil.example" });

      expect(respuesta).toMatchObject({ status: 403 });
    },
  );

  it.each(["localhost", "127.0.0.1"])(
    "escuchando en 0.0.0.0 no rechaza por Host el nombre permitido %s",
    async (nombre) => {
      const port = await arrancar("0.0.0.0");

      const respuesta = await postOverSocket("127.0.0.1", port, {
        host: `${nombre}:${String(port)}`,
      });

      expect(respuesta).not.toMatchObject({ status: 403 });
      expect(respuesta).toHaveProperty("status");
    },
  );
});
