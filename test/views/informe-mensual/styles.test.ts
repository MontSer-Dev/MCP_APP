// Colores de «Informe mensual» (pedido de la persona administradora: más color y una interfaz más vistosa).
// «Generar informe» en azul, «Descargar Excel» en verde (más claro en el tema oscuro, con texto oscuro), tarjetas de
// totales con un acento de color, aviso de «solo resumen» en ámbar y el enlace de descarga en una caja verde clarito
// que pasa a naranja cuando quedan pocos segundos. Los colores salen de variables y se comprueba el contraste:
// 4,5 para texto (WCAG) y 3 para los acentos gráficos sobre su fondo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(
  new URL("../../../views/informe-mensual/styles.css", import.meta.url),
  "utf8",
);
const VISTA = readFileSync(
  new URL("../../../views/informe-mensual/view.tsx", import.meta.url),
  "utf8",
);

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

const TEMAS = ["claro", "oscuro"] as const;

describe("Informe mensual: botones de colores", () => {
  it("«Generar informe» lleva la clase azul y «Descargar Excel» la verde", () => {
    expect(VISTA).toMatch(/className="im-boton im-boton-generar"[\s\S]*?Generar informe/);
    expect(VISTA).toMatch(/className="im-boton im-boton-descargar"[\s\S]*?Descargar Excel/);
  });

  it("las reglas usan variables: azul para generar y verde para descargar, con su texto", () => {
    expect(regla(".im-boton-generar")).toContain("background: var(--im-azul)");
    expect(regla(".im-boton-generar")).toContain("color: var(--im-sobre-azul)");
    expect(regla(".im-boton-descargar")).toContain("background: var(--im-verde)");
    expect(regla(".im-boton-descargar")).toContain("color: var(--im-sobre-verde)");
  });

  it.each([
    ["--im-azul", "--im-sobre-azul"],
    ["--im-verde", "--im-sobre-verde"],
  ])("%s tiene contraste suficiente con su texto en los dos temas", (fondo, texto) => {
    for (const tema of TEMAS) {
      expect(
        contraste(respaldo(texto, tema), respaldo(fondo, tema)),
        `${fondo} ${tema}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("en el tema oscuro el verde es más claro que en el claro", () => {
    expect(luminancia(respaldo("--im-verde", "oscuro"))).toBeGreaterThan(
      luminancia(respaldo("--im-verde", "claro")),
    );
  });
});

describe("Informe mensual: tarjetas de totales", () => {
  it("cada total es una tarjeta con su acento", () => {
    expect(VISTA).toContain("im-tarjeta im-tarjeta-sesiones");
    expect(VISTA).toContain("im-tarjeta im-tarjeta-imputadas");
    expect(VISTA).toContain("im-tarjeta im-tarjeta-reales");
    expect(VISTA).toContain("im-tarjeta im-tarjeta-sin-presupuesto");
    expect(VISTA).toContain("im-tarjeta im-tarjeta-ambito");
  });

  it.each([
    ["--im-acento-azul"],
    ["--im-acento-verde"],
    ["--im-acento-violeta"],
    ["--im-acento-ambar"],
  ])("%s se distingue del fondo de la tarjeta (3:1) en los dos temas", (acento) => {
    for (const tema of TEMAS) {
      expect(
        contraste(respaldo(acento, tema), respaldo("--im-fondo-control", tema)),
        `${acento} ${tema}`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("las tarjetas usan variables, sin colores sueltos", () => {
    for (const selector of [
      ".im-tarjeta-sesiones",
      ".im-tarjeta-imputadas",
      ".im-tarjeta-reales",
      ".im-tarjeta-sin-presupuesto",
    ]) {
      expect(regla(selector)).toMatch(/var\(--im-acento-/);
      expect(regla(selector)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });
});

describe("Informe mensual: avisos y enlace", () => {
  it("el aviso de solo resumen es legible sobre su fondo ámbar en los dos temas", () => {
    expect(regla(".im-alerta")).toContain("background: var(--im-fondo-aviso)");
    for (const tema of TEMAS) {
      expect(
        contraste(respaldo("--im-aviso", tema), respaldo("--im-fondo-aviso", tema)),
        tema,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("la caja del enlace es verde clarito y su texto es legible en los dos temas", () => {
    expect(regla(".im-enlace")).toContain("background: var(--im-fondo-enlace)");
    for (const tema of TEMAS) {
      expect(
        contraste(respaldo("--im-texto", tema), respaldo("--im-fondo-enlace", tema)),
        tema,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contraste(respaldo("--im-enlace-texto", tema), respaldo("--im-fondo-enlace", tema)),
        `enlace ${tema}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("con pocos segundos la caja pasa a naranja y se distingue del fondo (3:1)", () => {
    expect(regla(".im-enlace-pronto")).toContain("var(--im-pronto)");
    for (const tema of TEMAS) {
      expect(
        contraste(respaldo("--im-pronto", tema), respaldo("--im-fondo-enlace", tema)),
        tema,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});
