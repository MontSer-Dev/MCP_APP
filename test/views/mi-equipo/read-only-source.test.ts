// Parte 12, D14 y prueba 11 del plan: «"Mi equipo" no ofrece ninguna acción de escritura». Además de la prueba
// de comportamiento (view.test.tsx), el código del widget no nombra ninguna herramienta que no sea mi_equipo
// ni ningún control de escritura.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CARPETA = new URL("../../../views/mi-equipo/", import.meta.url);

function fuentes(): string[] {
  return readdirSync(CARPETA)
    .filter((fichero) => /\.(ts|tsx)$/.test(fichero))
    .map((fichero) => readFileSync(new URL(fichero, CARPETA), "utf8"));
}

describe("Mi equipo: solo lectura", () => {
  it("la única herramienta que llama es mi_equipo", () => {
    const herramientas = fuentes().flatMap((codigo) =>
      [...codigo.matchAll(/useCallTool\(\s*["']([^"']+)["']/g)].map((m) => m[1]),
    );

    expect(herramientas).toEqual(["mi_equipo"]);
  });

  it("no nombra ninguna herramienta de escritura", () => {
    // Los comentarios pueden explicar la regla; el código no puede nombrar una herramienta de escritura.
    const codigo = fuentes()
      .join("\n")
      .split("\n")
      .filter((linea) => !/^\s*(\/\/|\/\*|\*)/.test(linea))
      .join("\n");

    expect(codigo).not.toMatch(
      /iniciar_tarea|parar_tarea|crear_tarea|editar_tarea|completar_tarea|borrar_tarea|corregir_sesion|anular_sesion|gestionar_/,
    );
  });

  it("no tiene formularios ni campos de entrada", () => {
    for (const codigo of fuentes()) {
      expect(codigo).not.toMatch(/<(form|input|textarea|select)\b/);
    }
  });
});
