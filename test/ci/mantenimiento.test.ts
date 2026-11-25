// Parte 9, B2 (S2.7 y S9): mantenimiento. Dependabot revisa cada semana todos los ecosistemas que usa el
// repositorio sin romper las versiones exactas, y el job image de la CI guarda en caché la base de datos de
// Trivy (pendiente de la Parte 8, PR B: avisos R3-trivy-db-network-flake y R4-trivy-db-download-no-cache)
// sin tocar la puerta de vulnerabilidades altas y críticas.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Un fichero que falta se lee como vacío: así cada prueba falla por su motivo y no la suite entera.
const leer = (fichero: string) => {
  const ruta = new URL(`../../${fichero}`, import.meta.url);
  return existsSync(ruta) ? readFileSync(ruta, "utf8") : "";
};

// Cada bloque `updates` de dependabot.yml, indexado por su ecosistema.
const dependabot = leer(".github/dependabot.yml");
const bloques = new Map(
  dependabot
    .split(/^ {2}- package-ecosystem: /m)
    .slice(1)
    .map((bloque) => [(bloque.match(/^"?([a-z-]+)"?/) ?? [])[1] ?? "", bloque] as const),
);
const bloque = (ecosistema: string) => bloques.get(ecosistema) ?? "";
const ECOSISTEMAS = ["npm", "github-actions", "docker", "docker-compose"] as const;

// Solo el job image del workflow (mismo recorte que test/deploy/trivy-ci.test.ts).
const ci = leer(".github/workflows/ci.yml");
const inicio = ci.indexOf("\n  image:\n");
const siguiente = ci.slice(inicio + 1).search(/\n {2}[a-z][a-z0-9-]*:\n/);
const job = siguiente === -1 ? ci.slice(inicio) : ci.slice(inicio, inicio + 1 + siguiente);
const pasoCache = job.indexOf("uses: actions/cache@");
const pasoTrivy = job.indexOf("- name: Scan the image (Trivy, high and critical)");
const TRIVY =
  "aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb";

describe("B2: Dependabot semanal", () => {
  it("usa la versión 2 del formato y cubre todos los ecosistemas del repositorio", () => {
    expect(dependabot).toMatch(/^version: 2$/m);
    expect([...bloques.keys()].sort()).toEqual([...ECOSISTEMAS].sort());
  });

  it.each(ECOSISTEMAS)("%s se revisa cada semana con un límite de PR abiertas", (ecosistema) => {
    expect(bloque(ecosistema)).toMatch(/schedule:\s*\n\s+interval: weekly\b/);
    expect(bloque(ecosistema)).toMatch(/open-pull-requests-limit: [1-9]\d*\b/);
  });

  it("npm sube la versión exacta en package.json en lugar de convertirla en un rango", () => {
    expect(bloque("npm")).toMatch(/versioning-strategy: increase\b/);
    expect(bloque("npm")).toMatch(/directory: "\/"/);
  });

  it("las imágenes de los Dockerfile y de los compose están todas cubiertas", () => {
    for (const carpeta of ["/", "/.devcontainer", "/deploy/keycloak"]) {
      expect(bloque("docker")).toContain(`- "${carpeta}"`);
    }
    for (const carpeta of ["/deploy", "/.devcontainer"]) {
      expect(bloque("docker-compose")).toContain(`- "${carpeta}"`);
    }
    expect(bloque("github-actions")).toMatch(/directory: "\/"/);
  });

  it("ninguna agrupación absorbe las actualizaciones de seguridad", () => {
    expect(dependabot).not.toMatch(/applies-to: security-updates/);
  });
});

describe("B2: caché de la base de datos de Trivy en la CI", () => {
  it("el job image guarda la base en caché con actions/cache fijada por SHA de 40 caracteres", () => {
    expect(job).toMatch(/uses: actions\/cache@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
    expect(job).not.toMatch(/uses: actions\/cache@v/);
  });

  it("la caché se restaura antes del análisis y Trivy usa esa carpeta", () => {
    expect(pasoCache).toBeGreaterThan(-1);
    expect(pasoTrivy).toBeGreaterThan(pasoCache);
    expect(job.slice(pasoCache, pasoTrivy)).toContain("path: ${{ runner.temp }}/trivy-cache");
    const trivy = job.slice(pasoTrivy);
    expect(trivy).toContain('--volume "$RUNNER_TEMP/trivy-cache:/cache"');
    expect(trivy).toContain("--cache-dir /cache");
  });

  it("la caché no desactiva la actualización de la base ni debilita la puerta", () => {
    const trivy = job.slice(pasoTrivy);
    expect(trivy).toContain(TRIVY);
    expect(trivy).toContain("--scanners vuln --severity HIGH,CRITICAL --exit-code 1");
    expect(trivy).toContain("--ignorefile /scan/.trivyignore.yaml --input /scan/image.tar");
    expect(trivy).toContain('--volume "$RUNNER_TEMP/scan:/scan:ro"');
    expect(trivy).not.toContain("--skip-db-update");
    expect(trivy).not.toContain("--ignore-unfixed");
    expect(trivy).not.toContain("docker.sock");
  });

  it("los disparadores y permisos del workflow siguen igual", () => {
    expect(ci).toMatch(
      /^on:\n {2}pull_request:\n {4}branches: \[main\]\n {2}push:\n {4}branches: \[main\]\n/m,
    );
    expect(ci).toMatch(/^permissions:\n {2}contents: read\n/m);
  });
});

describe("B2: procedimiento de mantenimiento", () => {
  const doc = leer("docs/mantenimiento.md");

  it("documenta la revisión mensual con el comando de las pruebas de caracterización", () => {
    expect(doc).toContain("npx vitest run test/characterization");
    expect(doc).toMatch(/Dependabot/);
    expect(doc).toMatch(/mensual/i);
  });
});
