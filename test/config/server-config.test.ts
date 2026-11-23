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
      allowedHosts: ["localhost", "127.0.0.1"],
      maxBodyBytes: 65_536,
      rateLimitPerMinute: 120,
      personRateLimitPerMinute: 60,
      writeLimitPerMinute: 20,
      writeLimitPerDay: 200,
    });
  });

  it("acepta valores válidos del entorno", () => {
    expect(
      loadServerConfig({
        HOST: "0.0.0.0",
        PORT: "8080",
        ALLOWED_ORIGINS: "https://app.example.com, http://localhost:8080",
        ALLOWED_HOSTS: "app.example.com, localhost",
        MAX_BODY_BYTES: "2048",
        RATE_LIMIT_PER_MINUTE: "60",
        PERSON_RATE_LIMIT_PER_MINUTE: "30",
        WRITE_LIMIT_PER_MINUTE: "10",
        WRITE_LIMIT_PER_DAY: "100",
      }),
    ).toEqual({
      host: "0.0.0.0",
      port: 8080,
      allowedOrigins: ["https://app.example.com", "http://localhost:8080"],
      allowedHosts: ["app.example.com", "localhost"],
      maxBodyBytes: 2048,
      rateLimitPerMinute: 60,
      personRateLimitPerMinute: 30,
      writeLimitPerMinute: 10,
      writeLimitPerDay: 100,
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
    ["RATE_LIMIT_PER_MINUTE", "0"],
    ["RATE_LIMIT_PER_MINUTE", "1000001"],
    ["PERSON_RATE_LIMIT_PER_MINUTE", "0"],
    ["PERSON_RATE_LIMIT_PER_MINUTE", "abc"],
    ["WRITE_LIMIT_PER_MINUTE", "abc"],
    ["WRITE_LIMIT_PER_DAY", "-1"],
    ["MAX_BODY_BYTES", "0"],
    ["MAX_BODY_BYTES", "abc"],
    ["MAX_BODY_BYTES", "1023"],
    ["MAX_BODY_BYTES", "1048577"],
    ["ALLOWED_HOSTS", ""],
    ["ALLOWED_HOSTS", "*"],
    ["ALLOWED_HOSTS", "app.example.com:443"],
    ["ALLOWED_HOSTS", "https://app.example.com"],
    ["ALLOWED_HOSTS", "app example.com"],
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

describe("orígenes por defecto", () => {
  it("siguen al puerto configurado (aviso R3-default-origins-port-coupling de la revisión)", () => {
    expect(loadServerConfig({ PORT: "8080" }).allowedOrigins).toEqual([
      "http://localhost:8080",
      "http://127.0.0.1:8080",
    ]);
  });

  // Aviso B1 del verificador de la PR B: el origen de un puerto por defecto no lleva puerto.
  it.each([
    ["80", ["http://localhost", "http://127.0.0.1"]],
    ["03000", ["http://localhost:3000", "http://127.0.0.1:3000"]],
  ])("con PORT=%s arranca con los orígenes normalizados", (port, origenes) => {
    expect(loadServerConfig({ PORT: port }).allowedOrigins).toEqual(origenes);
  });
});

describe("ALLOWED_HOSTS en mayúsculas", () => {
  it("se normaliza a minúsculas, porque mcp-use compara el Host ya en minúsculas", () => {
    expect(loadServerConfig({ ALLOWED_HOSTS: "LOCALHOST, App.Example.com" }).allowedHosts).toEqual([
      "localhost",
      "app.example.com",
    ]);
  });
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
