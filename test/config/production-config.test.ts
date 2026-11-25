// Parte 8, C2 (S2.6, S3.4: «Configuración de producción por variables de entorno […] Valídala al arrancar»;
// L17). Con NODE_ENV=production, que la imagen fija siempre, el servidor exige PostgreSQL y HTTPS en el
// emisor, el recurso y los orígenes, y que los orígenes se fijen a mano (los de por defecto son de
// desarrollo). Fuera de producción no cambia nada. Valores sintéticos.
import { describe, expect, it } from "vitest";
import { assertProductionReady } from "../../src/config/production-config.ts";

const PRODUCCION = {
  NODE_ENV: "production",
  PERSISTENCE: "postgres",
  OAUTH_ISSUER: "https://localhost/auth/realms/mcp-app",
  MCP_RESOURCE_URL: "https://localhost/mcp",
  MCP_URL: "https://localhost",
  ALLOWED_ORIGINS: "https://localhost",
};

describe("C2: configuración de producción", () => {
  it("acepta PostgreSQL con emisor, recurso y orígenes https", () => {
    expect(() => {
      assertProductionReady(PRODUCCION);
    }).not.toThrow();
  });

  it.each([
    ["PERSISTENCE", "memory"],
    ["OAUTH_ISSUER", "http://localhost:8180/realms/mcp-app-dev"],
    ["MCP_RESOURCE_URL", "http://localhost:3000/mcp"],
    // MCP_URL es la URL pública que mcp-use usa para las vistas y de la que Claude calcula el dominio del widget.
    ["MCP_URL", "http://localhost:3000"],
    ["MCP_URL", undefined],
    ["ALLOWED_ORIGINS", "https://localhost,http://localhost:3000"],
    ["ALLOWED_ORIGINS", undefined],
  ] as const)("en producción rechaza %s = %s", (variable, valor) => {
    expect(() => {
      assertProductionReady({ ...PRODUCCION, [variable]: valor });
    }).toThrow(`El servidor no está configurado: ${variable}.`);
  });

  // Parte 9, B1 (docs/monitorizacion.md, cambio 2): en `debug` o `trace` el registrador de mcp-use añade
  // entradas, salidas y cuerpos (contenido de tareas). En producción solo se admite `info` o no fijarla.
  it.each(["debug", "trace", "DEBUG", "cualquiera"])(
    "en producción rechaza MCP_USE_LOG_LEVEL = %s",
    (valor) => {
      expect(() => {
        assertProductionReady({ ...PRODUCCION, MCP_USE_LOG_LEVEL: valor });
      }).toThrow("El servidor no está configurado: MCP_USE_LOG_LEVEL.");
    },
  );

  it.each([undefined, "", "info"])("en producción admite MCP_USE_LOG_LEVEL = %s", (valor) => {
    expect(() => {
      assertProductionReady({ ...PRODUCCION, MCP_USE_LOG_LEVEL: valor });
    }).not.toThrow();
  });

  it("fuera de producción MCP_USE_LOG_LEVEL=debug sigue permitido", () => {
    expect(() => {
      assertProductionReady({ NODE_ENV: "development", MCP_USE_LOG_LEVEL: "debug" });
    }).not.toThrow();
  });

  it("el mensaje no repite el valor recibido", () => {
    expect(() => {
      assertProductionReady({ ...PRODUCCION, OAUTH_ISSUER: "http://emisor-sintetico.invalid" });
    }).not.toThrow("emisor-sintetico");
  });

  // `mcp-use build` fija NODE_ENV=production y MCP_USE_PHASE=build e importa index.ts solo para leer las
  // herramientas y las vistas, sin servir nada; la imagen se compila con valores sintéticos en memoria.
  it("durante la compilación (MCP_USE_PHASE=build) no exige nada", () => {
    expect(() => {
      assertProductionReady({ ...PRODUCCION, PERSISTENCE: "memory", MCP_USE_PHASE: "build" });
    }).not.toThrow();
  });

  it("cualquier otra fase sí lo exige", () => {
    expect(() => {
      assertProductionReady({ ...PRODUCCION, PERSISTENCE: "memory", MCP_USE_PHASE: "start" });
    }).toThrow("El servidor no está configurado: PERSISTENCE.");
  });

  it.each([undefined, "development", "test"])("con NODE_ENV=%s no exige nada", (nodeEnv) => {
    expect(() => {
      assertProductionReady({
        NODE_ENV: nodeEnv,
        PERSISTENCE: "memory",
        OAUTH_ISSUER: "http://localhost:8180/realms/mcp-app-dev",
      });
    }).not.toThrow();
  });
});
