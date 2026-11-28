// Hallazgo del primer uso real del comando de importación en la imagen (cierre de la Parte 13): la imagen ejecuta
// `src/import/main.ts` y `src/persistence/migrate-cli.ts` con Node a pelo (type stripping, sin compilar), y Node
// solo BORRA los tipos: rechaza la sintaxis de TypeScript que genera código (parámetros de propiedad como
// `constructor(private readonly pool: Pool) {}`, enum, namespace). El servidor no lo notó porque mcp-use lo compila.
// Esta prueba recorre todos los ficheros que cargan esos comandos (importar, migrar y el de equipos) y falla si alguno no es ejecutable sin compilar.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const COMANDOS = [
  "src/import/main.ts",
  "src/persistence/migrate-cli.ts",
  "src/admin/teams-main.ts",
];

// Imports relativos de un fichero (con o sin «type»; los «import type» se descartan porque Node los borra).
function importsLocales(fichero: string, texto: string): string[] {
  return [
    ...texto.matchAll(/^\s*(?:import|export)\s(?!type\s)[^"';]*?["'](\.[^"']+\.ts)["']/gm),
  ].map((m) => resolve(dirname(fichero), m[1] ?? ""));
}

function ficherosQueCarga(entrada: string): string[] {
  const vistos = new Set<string>();
  const pendientes = [resolve(RAIZ, entrada)];
  for (let actual = pendientes.pop(); actual !== undefined; actual = pendientes.pop()) {
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    pendientes.push(...importsLocales(actual, readFileSync(actual, "utf8")));
  }
  return [...vistos].sort();
}

describe("los comandos que la imagen ejecuta sin compilar", () => {
  it.each(COMANDOS)("%s solo carga ficheros que Node entiende borrando los tipos", (comando) => {
    const rechazados: string[] = [];
    for (const fichero of ficherosQueCarga(comando)) {
      try {
        stripTypeScriptTypes(readFileSync(fichero, "utf8"), { mode: "strip" });
      } catch {
        rechazados.push(relative(RAIZ, fichero).replaceAll("\\", "/"));
      }
    }

    expect(rechazados).toEqual([]);
  });
});
