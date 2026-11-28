// Colores de «Resumen de tareas»: tarjetas con franja de color (azul, verde y ámbar) y botón «Ver horas» en azul.
// Los colores salen de variables con respaldo hexadecimal en los dos temas; se comprueba el contraste: 4,5 para
// el texto del botón (WCAG) y 3 para los acentos gráficos sobre el fondo de la tarjeta.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(
  new URL("../../../views/resumen-tareas/styles.css", import.meta.url),
  "utf8",
);
const VISTA = readFileSync(
  new URL("../../../views/resumen-tareas/view.tsx", import.meta.url),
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

describe("Resumen de tareas: botones-enlace", () => {
  it("el nombre del cliente y el número del presupuesto son botones con la clase de enlace", () => {
    expect(VISTA).toMatch(/className="rt-enlace"/);
    expect(regla(".rt-enlace")).toContain("color: var(--rt-enlace)");
    expect(regla(".rt-enlace")).toContain("background: none");
  });

  it("el enlace es azul y se lee (4,5) sobre el fondo del widget y de la tarjeta en los dos temas", () => {
    for (const tema of TEMAS) {
      for (const fondo of ["--rt-fondo", "--rt-fondo-tarjeta"]) {
        expect(
          contraste(respaldo("--rt-enlace", tema), respaldo(fondo, tema)),
          `${fondo} ${tema}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("el panel de detalle usa el fondo y el borde de las tarjetas", () => {
    expect(VISTA).toContain('aria-label="Detalle del cliente"');
    expect(regla(".rt-panel")).toContain("background: var(--rt-fondo-tarjeta)");
    expect(regla(".rt-panel")).toContain("border: 1px solid var(--rt-borde)");
  });
});

describe("Resumen de tareas: solo lectura", () => {
  it("ya no hay botón «Ver horas» ni se escribe en el chat; solo useCallTool de lectura", () => {
    expect(VISTA).not.toContain("Ver horas");
    expect(VISTA).not.toContain("useSendFollowUp");
    expect(VISTA).toContain('useCallTool("consultar_horas")');
    expect(VISTA).toContain('useCallTool("listar_presupuestos")');
  });
});

describe("Resumen de tareas: tarjetas", () => {
  it("cada tarjeta tiene su acento", () => {
    expect(VISTA).toContain("rt-tarjeta rt-tarjeta-pendientes");
    expect(VISTA).toContain("rt-tarjeta rt-tarjeta-completadas");
    expect(VISTA).toContain("rt-tarjeta rt-tarjeta-vencidas");
  });

  it("el fondo de la tarjeta vale como el de los controles de Informe mensual", () => {
    expect(CSS).toMatch(/--rt-fondo-tarjeta:\s*var\(--color-background-secondary, #f5f4ef\)/);
    expect(CSS).toMatch(/--rt-fondo-tarjeta:\s*var\(--color-background-secondary, #2a2a27\)/);
  });

  it("los acentos son azul, verde y ámbar en claro y oscuro", () => {
    const esperado = {
      "--rt-acento-azul": ["#1d4ed8", "#8fb0ff"],
      "--rt-acento-verde": ["#2e7d32", "#81c784"],
      "--rt-acento-ambar": ["#b45309", "#f2b84b"],
    } as const;
    for (const [variable, [claro, oscuro]] of Object.entries(esperado)) {
      expect(respaldo(variable, "claro").toLowerCase()).toBe(claro);
      expect(respaldo(variable, "oscuro").toLowerCase()).toBe(oscuro);
    }
  });

  it.each([["--rt-acento-azul"], ["--rt-acento-verde"], ["--rt-acento-ambar"]])(
    "%s se distingue del fondo de la tarjeta (3:1) en los dos temas",
    (acento) => {
      for (const tema of TEMAS) {
        expect(
          contraste(respaldo(acento, tema), respaldo("--rt-fondo-tarjeta", tema)),
          `${acento} ${tema}`,
        ).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it("las tarjetas usan variables, sin colores sueltos", () => {
    for (const selector of [
      ".rt-tarjeta-pendientes",
      ".rt-tarjeta-completadas",
      ".rt-tarjeta-vencidas",
    ]) {
      expect(regla(selector)).toMatch(/var\(--rt-acento-/);
      expect(regla(selector)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });
});
