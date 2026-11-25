import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Parte 9, A3: prueba de carga con k6 contra el ENTORNO DE PRUEBAS (S2.5, S3.4). Herramienta e imagen
// aprobadas por el responsable: grafana/k6:2.3.0 fijada por digest.
const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const lanzador = leer("scripts/pruebas/carga.sh");
const capacidad = leer("scripts/pruebas/carga/capacidad.js");
const limites = leer("scripts/pruebas/carga/limites.js");
const diario = leer("scripts/pruebas/carga/limite-diario.js");
const comun = leer("scripts/pruebas/carga/comun.js");
const guiones = [capacidad, limites, diario, comun];

describe("A3: prueba de carga con k6 en el entorno de pruebas", () => {
  it("usa la imagen de k6 aprobada, fijada por digest, y sin estadísticas de uso", () => {
    expect(lanzador).toContain(
      "imagen=grafana/k6:2.3.0@sha256:2dd4756ec6e14e62778916e1eb850108e4b499304c02df56760fa0bdb0fba0b8",
    );
    expect(lanzador).toContain("--no-usage-report");
    expect(lanzador).toContain("-e K6_NO_USAGE_REPORT=true");
  });

  it("solo actúa sobre el proyecto mcp-app-pruebas y su red, nunca sobre la producción local", () => {
    expect(lanzador).toMatch(/^proyecto=mcp-app-pruebas$/m);
    expect(lanzador).toContain('--network "container:${proyecto}-caddy-1"');
    for (const texto of [lanzador, ...guiones]) {
      expect(texto).not.toContain("mcp-app-produccion");
      expect(texto).not.toMatch(/mcp-app-copias|mcp-app-clave-copias/);
    }
  });

  it("solo entran en k6 las contraseñas de pepe y luis, y los resultados quedan fuera del repositorio", () => {
    expect(lanzador).toContain("-e PEPE_PASSWORD -e LUIS_PASSWORD");
    expect(lanzador.match(/ -e [A-Z0-9_]+/g)).toEqual([
      " -e PEPE_PASSWORD",
      " -e LUIS_PASSWORD",
      " -e K6_NO_USAGE_REPORT",
      " -e SSL_CERT_FILE",
    ]);
    expect(lanzador).toMatch(/^salida=C:\/mcp-app-pruebas\/carga$/m);
    expect(lanzador).not.toMatch(/--env-file|docker compose config/);
  });

  it("verifica TLS contra la raíz del Caddy de pruebas y nunca la desactiva", () => {
    expect(lanzador).toContain('"${proyecto}-caddy-1:/data/caddy/pki/authorities/local/root.crt"');
    expect(lanzador).toContain("-e SSL_CERT_FILE=/resultados/caddy-raiz.crt");
    for (const texto of [lanzador, ...guiones]) {
      expect(texto).not.toMatch(/insecureSkipTLSVerify|K6_INSECURE_SKIP_TLS_VERIFY|insecure-skip/i);
    }
  });

  it("nunca muestra tokens ni contraseñas", () => {
    expect(lanzador).not.toContain("--http-debug");
    for (const texto of guiones) {
      expect(texto).not.toMatch(/console\.\w+\([^)]*(token|password|contrasena|Bearer)/i);
      expect(texto).not.toMatch(/httpDebug/);
    }
    expect(comun).toContain("const ENV = globalThis.__ENV;");
    expect(comun).toContain("ENV.PEPE_PASSWORD");
    expect(comun).toContain("ENV.LUIS_PASSWORD");
    expect(comun).toContain('client_id: "zap-pruebas"');
  });

  it("la prueba de capacidad sube por escalones y se detiene si los errores o la latencia se disparan", () => {
    expect(capacidad).toContain('executor: "constant-arrival-rate"');
    expect(capacidad).toContain('threshold: "rate<0.05"');
    expect(capacidad).toContain('threshold: "p(95)<2000"');
    expect(capacidad.match(/abortOnFail: true/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("las pruebas de límites exigen que todas sus comprobaciones se cumplan", () => {
    expect(lanzador).toMatch(/^ {2}capacidad \| limites \| limite-diario\) ;;$/m);
    for (const guion of [limites, diario]) {
      expect(guion).toContain('thresholds: { checks: ["rate==1"] }');
    }
    expect(limites).toContain("escrituras_minuto");
    expect(diario).toContain("escrituras_dia");
  });
});
