// Colores de «Mi equipo» (pedido de la persona responsable): «Semana anterior» en azul, «Semana siguiente» en verde
// y las barras de horas en azul clarito. Los colores salen de variables (con respaldo para cada tema) y se
// comprueba el contraste: 4,5 para el texto de los botones y 3 para la barra sobre su pista (WCAG, componentes
// gráficos). En el tema oscuro, el verde es más claro y lleva texto oscuro, como en los demás widgets.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("../../../views/mi-equipo/styles.css", import.meta.url), "utf8");
const VISTA = readFileSync(new URL("../../../views/mi-equipo/view.tsx", import.meta.url), "utf8");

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

function regla(selector: string): string {
  const inicio = CSS.indexOf(`${selector} {`);
  expect(inicio, selector).toBeGreaterThanOrEqual(0);
  return CSS.slice(inicio, CSS.indexOf("}", inicio));
}

describe("Mi equipo: botones de semana", () => {
  it("«Semana anterior» lleva la clase azul y «Semana siguiente» la verde", () => {
    expect(VISTA).toMatch(/className="me-boton me-boton-anterior"[\s\S]*?Semana anterior/);
    expect(VISTA).toMatch(/className="me-boton me-boton-siguiente"[\s\S]*?Semana siguiente/);
  });

  it("las reglas usan variables: azul para la anterior y verde para la siguiente, con su texto", () => {
    const anterior = regla(".me-boton-anterior");
    expect(anterior).toContain("background: var(--me-azul)");
    expect(anterior).toContain("color: var(--me-sobre-azul)");
    const siguiente = regla(".me-boton-siguiente");
    expect(siguiente).toContain("background: var(--me-verde)");
    expect(siguiente).toContain("color: var(--me-sobre-verde)");
  });

  it.each([
    ["--me-azul", "--me-sobre-azul"],
    ["--me-verde", "--me-sobre-verde"],
  ])("%s tiene contraste suficiente con su texto en los dos temas", (fondo, texto) => {
    for (const tema of ["claro", "oscuro"] as const) {
      expect(
        contraste(respaldo(texto, tema), respaldo(fondo, tema)),
        `${fondo} ${tema}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("en el tema oscuro el verde es más claro que en el claro", () => {
    expect(luminancia(respaldo("--me-verde", "oscuro"))).toBeGreaterThan(
      luminancia(respaldo("--me-verde", "claro")),
    );
  });
});

describe("Mi equipo: barras de horas en azul clarito", () => {
  it("el relleno usa la variable del azul claro", () => {
    expect(regla(".me-relleno")).toContain("background: var(--me-barra)");
    expect(regla(".me-relleno")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("el azul del relleno es más claro que el de los botones en los dos temas", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      expect(luminancia(respaldo("--me-barra", tema)), tema).toBeGreaterThan(
        luminancia(respaldo("--me-azul", tema)),
      );
    }
  });

  // Decisión de la persona responsable (opción A): un azul claro no llega a contraste 3 sobre una pista pálida, así que
  // la barra lleva un contorno azul oscuro y el 3 (WCAG, componentes gráficos) se exige a ESE contorno frente al fondo.
  it("la barra lleva un contorno de variable que contrasta al menos 3 con el fondo en los dos temas", () => {
    expect(regla(".me-barra")).toContain("border: 1px solid var(--me-barra-borde)");
    for (const tema of ["claro", "oscuro"] as const) {
      expect(
        contraste(respaldo("--me-barra-borde", tema), respaldo("--me-fondo", tema)),
        `contorno de la barra sobre el fondo, ${tema}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("Mi equipo: botón «Generar informe mensual» en morado", () => {
  it("la regla usa las variables del morado y su texto", () => {
    const informe = regla(".me-boton-informe");
    expect(informe).toContain("background: var(--me-morado)");
    expect(informe).toContain("color: var(--me-sobre-morado)");
    expect(informe).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("el morado tiene contraste suficiente con su texto en los dos temas", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      expect(
        contraste(respaldo("--me-sobre-morado", tema), respaldo("--me-morado", tema)),
        tema,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("en el tema oscuro el morado es más claro que en el claro", () => {
    expect(luminancia(respaldo("--me-morado", "oscuro"))).toBeGreaterThan(
      luminancia(respaldo("--me-morado", "claro")),
    );
  });
});
