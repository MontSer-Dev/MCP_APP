// Comprobaciones automáticas de la Parte 3 (C13), criterios del plan: «Ningún fichero de src/dominio ni
// src/persistencia importa mcp-use» y «Ninguna consulta SQL se construye concatenando texto». Además, la
// regla de capas de docs/arquitectura.md: el dominio no importa mcp-use, PostgreSQL, Zod ni otras capas.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));

function sourceFiles(folder: string): string[] {
  return readdirSync(join(SRC, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => join(SRC, folder, file));
}

// Especificadores de todos los import y export … from del texto.
function importsOf(source: string): string[] {
  return [...source.matchAll(/(?:import|export)[^"';]*?from\s+["']([^"']+)["']/g)].map(
    (match) => match[1] ?? "",
  );
}

// Devuelve los imports prohibidos: paquetes por prefijo, o rutas relativas que entran en otra capa.
function forbiddenImports(
  file: string,
  source: string,
  packages: readonly string[],
  layers: readonly string[],
): string[] {
  return importsOf(source).filter((spec) => {
    if (packages.some((p) => spec === p || spec.startsWith(`${p}/`))) return true;
    if (!spec.startsWith(".")) return false;
    const target = resolve(join(file, ".."), spec);
    return layers.some((layer) => target.startsWith(join(SRC, layer)));
  });
}

// Consultas construidas concatenando texto: el texto que recibe .query(…) es una plantilla con ${…} o se
// une con +. Los mensajes de error pueden interpolar; las consultas, nunca (los valores van como $1, $2…).
function interpolatedTemplates(source: string): string[] {
  const templates = [...source.matchAll(/\.query(?:<[^>(]*>)?\(\s*`[^`]*\$\{[^`]*`/g)];
  const concatenations = [
    ...source.matchAll(/\.query(?:<[^>(]*>)?\(\s*(?:"[^"]*"|'[^']*'|`[^`]*`)\s*\+/g),
  ];
  return [...templates, ...concatenations].map((match) => match[0]);
}

const DOMAIN_FORBIDDEN_PACKAGES = ["mcp-use", "@modelcontextprotocol", "pg", "zod"];
const DOMAIN_FORBIDDEN_LAYERS = ["mcp", "persistence", "security"];
const PERSISTENCE_FORBIDDEN_PACKAGES = ["mcp-use", "@modelcontextprotocol"];
const PERSISTENCE_FORBIDDEN_LAYERS = ["mcp"];

describe("los comprobadores detectan lo que deben (control negativo)", () => {
  const fichero = join(SRC, "domain", "ejemplo.ts");

  it("detectan un import de mcp-use, de pg y de otra capa", () => {
    const malo = [
      'import { MCPServer } from "mcp-use";',
      'import pg from "pg";',
      'import { send } from "../mcp/contracts.ts";',
      'import { type Task } from "./task.ts";',
    ].join("\n");

    expect(
      forbiddenImports(fichero, malo, DOMAIN_FORBIDDEN_PACKAGES, DOMAIN_FORBIDDEN_LAYERS),
    ).toEqual(["mcp-use", "pg", "../mcp/contracts.ts"]);
  });

  it("detectan una consulta construida con ${…} o con +", () => {
    const conPlantilla = "await pool.query(`SELECT * FROM app.tasks WHERE id = '${id}'`);";
    const conSuma = 'await client.query<Row>("SELECT * FROM app.tasks WHERE id = \'" + id + "\'");';

    expect(interpolatedTemplates(conPlantilla)).toHaveLength(1);
    expect(interpolatedTemplates(conSuma)).toHaveLength(1);
  });

  it("no confunden un mensaje de error ni una consulta parametrizada con una concatenación", () => {
    const bueno = [
      "throw new Error(`La migración ${file} falló`);",
      'await pool.query("SELECT * FROM app.tasks WHERE id = $1", [id]);',
      "await pool.query(`SELECT *\n FROM app.tasks WHERE id = $1`, [id]);",
    ].join("\n");

    expect(interpolatedTemplates(bueno)).toEqual([]);
  });
});

describe("criterios del plan sobre el código real", () => {
  it.each(sourceFiles("domain"))(
    "el dominio no importa mcp-use, pg, zod ni otras capas: %s",
    (file) => {
      const source = readFileSync(file, "utf8");

      expect(
        forbiddenImports(file, source, DOMAIN_FORBIDDEN_PACKAGES, DOMAIN_FORBIDDEN_LAYERS),
      ).toEqual([]);
    },
  );

  it.each(sourceFiles("persistence"))(
    "la persistencia no importa mcp-use ni la capa MCP: %s",
    (file) => {
      const source = readFileSync(file, "utf8");

      expect(
        forbiddenImports(
          file,
          source,
          PERSISTENCE_FORBIDDEN_PACKAGES,
          PERSISTENCE_FORBIDDEN_LAYERS,
        ),
      ).toEqual([]);
    },
  );

  it.each(sourceFiles("persistence"))("ninguna consulta concatena texto: %s", (file) => {
    expect(interpolatedTemplates(readFileSync(file, "utf8"))).toEqual([]);
  });
});
