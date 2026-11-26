// Parte 9, C1: el laboratorio queda aislado. Su código no escribe en disco ni abre conexiones de red, la
// aplicación no lo importa, no entra en el contexto de la imagen y sus textos son sintéticos.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findSuspectsInFile } from "../../src/privacy/real-data-detector.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const LAB = join(ROOT, "laboratorio");

function filesUnder(folder: string, extensions: readonly string[]): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => extensions.some((extension) => file.endsWith(extension)))
    .map((file) => join(folder, file));
}

const LAB_CODE = filesUnder(join(LAB, "servidores"), [".ts"]);

// Módulos de Node que escriben en disco, abren sockets o lanzan procesos.
const FORBIDDEN_MODULES =
  /from\s+["'](?:node:)?(?:fs|fs\/promises|net|http|https|http2|dgram|tls|dns|child_process|worker_threads|cluster|inspector)["']/;

// Llamadas de red globales: fetch suelto (no el método server.fetch), WebSocket, EventSource.
const GLOBAL_NETWORK = /(?<![.\w])fetch\s*\(|\bWebSocket\b|\bEventSource\b/;

describe("control negativo de los comprobadores", () => {
  it("detectan un import de fs o http y un fetch suelto", () => {
    expect(FORBIDDEN_MODULES.test('import { writeFileSync } from "node:fs";')).toBe(true);
    expect(FORBIDDEN_MODULES.test('import http from "http";')).toBe(true);
    expect(GLOBAL_NETWORK.test('await fetch("https://ejemplo.invalid")')).toBe(true);
  });

  it("no confunden server.fetch ni node:stream con red o disco", () => {
    expect(GLOBAL_NETWORK.test("await server.fetch(request)")).toBe(false);
    expect(FORBIDDEN_MODULES.test('import { PassThrough } from "node:stream";')).toBe(false);
  });
});

describe("el código del laboratorio no escribe en disco ni usa la red", () => {
  it("hay código que comprobar", () => {
    expect(LAB_CODE.length).toBeGreaterThan(0);
  });

  it.each(LAB_CODE)("sin módulos de disco, red ni procesos: %s", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(FORBIDDEN_MODULES);
  });

  it.each(LAB_CODE)("sin llamadas de red globales: %s", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(GLOBAL_NETWORK);
  });

  it.each(LAB_CODE)("no lee variables de entorno ni secretos: %s", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/process\.env/);
  });
});

describe("la aplicación no depende del laboratorio", () => {
  const appFiles = [
    join(ROOT, "index.ts"),
    ...filesUnder(join(ROOT, "src"), [".ts", ".tsx"]),
    ...filesUnder(join(ROOT, "views"), [".ts", ".tsx"]),
  ];

  it.each(appFiles)("no importa nada de laboratorio/: %s", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/laboratorio/);
  });

  it("el contexto de la imagen excluye laboratorio/ (.dockerignore)", () => {
    const lines = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n");

    expect(lines.map((line) => line.trim())).toContain("laboratorio");
  });
});

describe("los textos del laboratorio son sintéticos", () => {
  it.each(filesUnder(LAB, [".ts", ".md"]))("sin datos personales con aspecto real: %s", (file) => {
    expect(findSuspectsInFile(file, readFileSync(file, "utf8"))).toEqual([]);
  });
});
