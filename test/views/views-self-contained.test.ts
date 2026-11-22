// Hallazgo de la prueba manual de la Parte 5 (C11): en modo desarrollo, el servidor de mcp-use solo sirve los
// módulos de views/ y sus dependencias; un import a src/ responde 404, el iframe del host no carga el widget y
// Claude Desktop no lo muestra (Vitest sí resuelve esas rutas, por eso las pruebas no lo veían). mcp-use lo
// advierte: «Keep View code and CSS under its View folder». Cada widget solo importa de su carpeta y de
// paquetes; las copias de constantes del servidor se vigilan en widget-server-parity.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const VIEWS = fileURLToPath(new URL("../../views", import.meta.url));

function fuentes(): string[] {
  return readdirSync(VIEWS, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx|js|jsx)$/.test(file))
    .map((file) => join(VIEWS, file));
}

// Especificadores relativos o absolutos de los import y export … from (y de los import de solo efecto). Los
// «import type» no cuentan: TypeScript los borra al compilar y nunca llegan al navegador.
function importsLocales(source: string): string[] {
  const sinTipos = source
    .split(String.fromCharCode(10))
    .filter((linea) => !/^\s*import\s+type\s/.test(linea))
    .join(String.fromCharCode(10));
  return [
    ...sinTipos.matchAll(
      /(?:import|export)\s[^"';]*?["']([./][^"']*)["']|import\s+["']([./][^"']*)["']/g,
    ),
  ].map((m) => m[1] ?? m[2] ?? "");
}

describe("los widgets son autónomos", () => {
  it("ningún fichero de views/ importa nada de fuera de la carpeta de su widget", () => {
    const fuera = fuentes().flatMap((fichero) => {
      const carpetaDelWidget = join(VIEWS, relative(VIEWS, fichero).split(/[\\/]/)[0] ?? "");
      return importsLocales(readFileSync(fichero, "utf8"))
        .filter((ruta) => {
          if (ruta.startsWith("/")) return true;
          const destino = resolve(dirname(fichero), ruta);
          return relative(carpetaDelWidget, destino).startsWith("..");
        })
        .map((ruta) => `${relative(VIEWS, fichero)} → ${ruta}`);
    });

    expect(fuera).toEqual([]);
  });
});
