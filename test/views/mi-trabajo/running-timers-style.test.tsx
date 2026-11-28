// @vitest-environment jsdom
// Pedido de la persona responsable: la tarea en marcha aparece recuadrada y en naranja claro, para distinguirla de
// las abiertas. Se prueba que la fila lleva la clase, que la regla usa variables (nunca un color suelto) y que el
// texto se lee sobre el fondo naranja en los dos temas (contraste mínimo 4,5).
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RunningTimers } from "../../../views/mi-trabajo/running-timers.tsx";

afterEach(cleanup);

// Bajo jsdom, `new URL(...)` no es una URL de fichero para fs: se lee desde la raíz del proyecto.
const CSS = readFileSync(resolve(process.cwd(), "views/mi-trabajo/styles.css"), "utf8");

const CRONOMETRO = {
  sesion_id: "aa2b8c1e-abcd-4abc-8abc-abcdefabcd01",
  tarea_id: "bb2b8c1e-abcd-4abc-8abc-abcdefabcd02",
  titulo: "Revisión de red",
  inicio: "2026-11-27T17:17:00.000Z",
  inicio_local: "2026-11-27 18:17",
  revisar: false,
};

function luminancia(hex: string): number {
  const canal = (desde: number) => {
    const c = Number.parseInt(hex.slice(desde, desde + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

function contraste(a: string, b: string): number {
  const [clara, oscura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return ((clara ?? 0) + 0.05) / ((oscura ?? 0) + 0.05);
}

// Valor de respaldo (el hexadecimal) de una variable en el bloque :root (claro) o [data-theme="dark"] (oscuro).
function respaldo(variable: string, tema: "claro" | "oscuro"): string {
  const bloque = tema === "claro" ? ":root {" : '[data-theme="dark"] {';
  const inicio = CSS.indexOf(bloque);
  const cuerpo = CSS.slice(inicio, CSS.indexOf("}", inicio));
  const linea = cuerpo.split("\n").find((l) => l.trim().startsWith(`${variable}:`));
  const hex = /#[0-9a-f]{6}/i.exec(linea ?? "")?.[0];
  if (hex === undefined) throw new Error(`sin valor para ${variable} en el tema ${tema}`);
  return hex;
}

describe("tarea en marcha recuadrada en naranja claro", () => {
  it("la fila del cronómetro lleva la clase del recuadro", () => {
    render(
      <RunningTimers
        cronometros={[CRONOMETRO]}
        ahora={Date.parse("2026-11-27T17:17:22.000Z")}
        onParar={() => undefined}
        ocupadas={new Set()}
      />,
    );

    const fila = screen.getByRole("list", { name: "Cronómetros en marcha" }).firstElementChild;
    expect(fila?.className).toContain("mt-fila-en-marcha");
  });

  it("la regla pone borde y fondo naranjas a partir de variables", () => {
    const inicio = CSS.indexOf(".mt-fila-en-marcha {");
    expect(inicio).toBeGreaterThanOrEqual(0);
    const regla = CSS.slice(inicio, CSS.indexOf("}", inicio));

    expect(regla).toContain("background: var(--mt-naranja-fondo)");
    expect(regla).toContain("border: 1px solid var(--mt-naranja-borde)");
  });

  it.each(["claro", "oscuro"] as const)(
    "el texto se lee sobre el fondo naranja en el tema %s",
    (tema) => {
      expect(
        contraste(respaldo("--mt-texto", tema), respaldo("--mt-naranja-fondo", tema)),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contraste(respaldo("--mt-texto-suave", tema), respaldo("--mt-naranja-fondo", tema)),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );
});
