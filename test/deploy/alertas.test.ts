import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Parte 9, B1 (S4: «Las alertas se disparan en una prueba controlada»; docs/monitorizacion.md, sección 5):
// superposición con límites bajos para provocar 429 en el entorno de pruebas. Nunca en la producción local.
const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const alertas = leer("deploy/pruebas/docker-compose.alertas.yml");

describe("B1: superposición de la prueba controlada de alertas", () => {
  it("baja los cuatro límites a los valores de la propuesta", () => {
    expect(alertas).toContain('RATE_LIMIT_PER_MINUTE: "10"');
    expect(alertas).toContain('PERSON_RATE_LIMIT_PER_MINUTE: "5"');
    expect(alertas).toContain('WRITE_LIMIT_PER_MINUTE: "2"');
    expect(alertas).toContain('WRITE_LIMIT_PER_DAY: "5"');
  });

  it("solo afecta al servicio app y solo a los cuatro límites", () => {
    expect(alertas.match(/^ {2}\w+:$/gm)).toEqual(["  app:"]);
    expect(alertas.match(/^ {6}\w+:/gm)).toEqual([
      "      RATE_LIMIT_PER_MINUTE:",
      "      PERSON_RATE_LIMIT_PER_MINUTE:",
      "      WRITE_LIMIT_PER_MINUTE:",
      "      WRITE_LIMIT_PER_DAY:",
    ]);
  });

  it("se usa solo con el proyecto de pruebas", () => {
    expect(alertas).toContain("-p mcp-app-pruebas");
    expect(alertas).not.toContain("mcp-app-produccion");
  });
});
