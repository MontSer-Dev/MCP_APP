// Parte 6, C1 (S2.1): «Validación de la configuración al arrancar con Zod; valor inválido = el servidor no
// arranca.» Los valores por defecto son explícitos y seguros (escucha local, orígenes locales exactos); el
// error nombra la variable, nunca repite el valor recibido.
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadServerConfig } from "../../src/config/server-config.ts";

describe("configuración del servidor", () => {
  it("sin variables usa valores por defecto explícitos y locales", () => {
    expect(loadServerConfig({})).toEqual({
      host: "127.0.0.1",
      port: 3000,
      allowedOrigins: ["http://localhost:3000", "http://127.0.0.1:3000"],
    });
  });

  it("acepta valores válidos del entorno", () => {
    expect(
      loadServerConfig({
        HOST: "0.0.0.0",
        PORT: "8080",
        ALLOWED_ORIGINS: "https://app.example.com, http://localhost:8080",
      }),
    ).toEqual({
      host: "0.0.0.0",
      port: 8080,
      allowedOrigins: ["https://app.example.com", "http://localhost:8080"],
    });
  });

  it.each([
    ["HOST", "localhost-malo"],
    ["HOST", "999.1.1.1"],
    ["HOST", ""],
    ["PORT", "0"],
    ["PORT", "70000"],
    ["PORT", "3000abc"],
    ["PORT", ""],
    ["ALLOWED_ORIGINS", "*"],
    ["ALLOWED_ORIGINS", ""],
    ["ALLOWED_ORIGINS", "app.example.com"],
    ["ALLOWED_ORIGINS", "https://app.example.com/"],
    ["ALLOWED_ORIGINS", "https://app.example.com/ruta"],
    ["ALLOWED_ORIGINS", "ftp://app.example.com"],
    ["ALLOWED_ORIGINS", "https://usuario:clave@app.example.com"],
  ])(
    "%s=%j impide arrancar con un error que nombra la variable y no repite el valor",
    (variable, valor) => {
      let mensaje = "";
      try {
        loadServerConfig({ [variable]: valor });
      } catch (error) {
        mensaje = (error as Error).message;
      }
      expect(mensaje).toBe(`El servidor no está configurado: ${variable}.`);
    },
  );
});

describe("arranque de index.ts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("con una configuración inválida el servidor no arranca", async () => {
    vi.stubEnv("PORT", "no-es-un-puerto");
    vi.resetModules();
    await expect(import("../../index.ts")).rejects.toThrow(
      "El servidor no está configurado: PORT.",
    );
  });
});
