// Parte 8, B3 (S2.3, S3.2, S4; decisión L14): la CI construye la imagen de producción y la analiza con Trivy,
// fallando con vulnerabilidades altas o críticas. Trivy va en su imagen oficial fijada por digest (no una
// action de terceros), analiza la imagen guardada en un fichero (sin acceso al socket de Docker) y solo
// admite excepciones con justificación y caducidad, en .trivyignore.yaml.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (fichero: string) =>
  readFileSync(new URL(`../../${fichero}`, import.meta.url), "utf8");
const ci = leer(".github/workflows/ci.yml");
const job = ci.slice(ci.indexOf("\n  image:\n"));
const TRIVY =
  "aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb";

describe("B3: análisis de la imagen en la CI", () => {
  it("hay un job que construye la imagen de producción con el Dockerfile", () => {
    expect(ci).toContain("\n  image:\n");
    expect(job).toMatch(/docker build --tag mcp-app:ci \./);
  });

  it("usa Trivy en su imagen oficial fijada por digest", () => {
    expect(job).toContain(TRIVY);
    expect(job).not.toMatch(/uses: aquasecurity\//);
  });

  it("falla con vulnerabilidades altas o críticas, sin ocultar las que no tienen parche", () => {
    expect(job).toContain("--severity HIGH,CRITICAL");
    expect(job).toContain("--exit-code 1");
    expect(job).not.toContain("--ignore-unfixed");
  });

  it("analiza la imagen guardada en un fichero, sin el socket de Docker", () => {
    expect(job).toMatch(/docker save --output "\$RUNNER_TEMP\/image\.tar" mcp-app:ci/);
    expect(job).toContain("--input /scan/image.tar");
    expect(job).not.toContain("docker.sock");
  });

  it("solo admite las excepciones de .trivyignore.yaml", () => {
    expect(job).toContain("--ignorefile /scan/.trivyignore.yaml");
  });
});

describe("B3: excepciones de Trivy", () => {
  const entradas = leer(".trivyignore.yaml")
    .split(/^\s*- id: /m)
    .slice(1);

  it("hay excepciones, y cada una tiene justificación y fecha de caducidad", () => {
    expect(entradas.length).toBeGreaterThan(0);
    for (const entrada of entradas) {
      expect(entrada).toMatch(/^CVE-\d{4}-\d+\s/);
      // La justificación puede ir en una línea o plegada (`>-`) en las siguientes.
      const justificacion = (entrada.split("expired_at:")[0] ?? "")
        .replace(/^[\s\S]*?statement:\s*(>-?)?/, "")
        .trim();
      expect(justificacion.length).toBeGreaterThanOrEqual(40);
      expect(entrada).toMatch(/expired_at: \d{4}-\d{2}-\d{2}/);
    }
  });
});
