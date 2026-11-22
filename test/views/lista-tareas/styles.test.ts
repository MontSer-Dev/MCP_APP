// C8 (S10): «tema claro y oscuro correctos» y «El widget adopta el tema claro u oscuro y los estilos del
// chat donde se muestra». Los colores salen de las variables de estilo de MCP Apps que escribe
// ThemeProvider, con un respaldo para cada tema. CSP vacía (prueba 3): la hoja no carga nada externo.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(
  new URL("../../../views/lista-tareas/styles.css", import.meta.url),
  "utf8",
);
const VISTA = readFileSync(
  new URL("../../../views/lista-tareas/view.tsx", import.meta.url),
  "utf8",
);

// Valores de las propiedades de color: color, background, border y border-color.
function valoresDeColor(css: string): string[] {
  return [
    ...css.matchAll(
      /(?:^|[;{\s])(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|border)\s*:\s*([^;}]+)/g,
    ),
  ].map((coincidencia) => (coincidencia[1] ?? "").trim());
}

describe("C8: hoja de estilos del widget", () => {
  it("el widget importa su hoja de estilos", () => {
    expect(VISTA).toContain('import "./styles.css";');
  });

  it("todos los colores salen de variables, con las del host primero", () => {
    const valores = valoresDeColor(CSS);

    expect(valores.length).toBeGreaterThan(0);
    for (const valor of valores) {
      expect(valor, valor).toMatch(/var\(--/);
      expect(valor, valor).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    }
    expect(CSS).toMatch(/var\(--color-text-primary,/);
    expect(CSS).toMatch(/var\(--color-border-tertiary,/);
    expect(CSS).toMatch(/var\(--font-sans,/);
  });

  it("define un respaldo para el tema oscuro", () => {
    expect(CSS).toMatch(/\[data-theme="dark"\]\s*\{[^}]*--lt-texto:/);
  });

  it("no carga recursos externos", () => {
    expect(CSS).not.toMatch(/url\(/i);
    expect(CSS).not.toMatch(/@import/i);
  });
});

// Petición del usuario (L13): alta en rojo, media en naranja y baja en azul, con las variables de estado
// del host (danger, warning e info) y un respaldo con contraste suficiente en cada tema.
describe("C8: colores de la prioridad", () => {
  it.each([
    ["alta", "--lt-alta", "--color-text-danger"],
    ["media", "--lt-media", "--color-text-warning"],
    ["baja", "--lt-baja", "--color-text-info"],
  ])("la prioridad %s usa %s, que sale de %s", (nivel, propia, delHost) => {
    expect(CSS).toContain(`${propia}: var(${delHost},`);
    // Se comprueban subcadenas literales (sin expresiones regulares construidas con texto).
    const regla = CSS.slice(CSS.indexOf(`[data-prioridad="${nivel}"]`));
    expect(regla.slice(0, regla.indexOf("}"))).toContain(`color: var(${propia})`);
    const oscuro = CSS.slice(CSS.indexOf('[data-theme="dark"]'));
    expect(oscuro.slice(0, oscuro.indexOf("}"))).toContain(`${propia}:`);
  });
});

describe("C8: color de las tareas hechas", () => {
  it("«✓ Hecha» usa --lt-hecha, que sale de --color-text-success, con respaldo oscuro", () => {
    expect(CSS).toContain("--lt-hecha: var(--color-text-success,");
    expect(CSS).toMatch(/\[data-estado="completada"\]\s*\{[^}]*color:\s*var\(--lt-hecha\)/);
    expect(CSS).toMatch(/\[data-theme="dark"\]\s*\{[^}]*--lt-hecha:/);
  });
});
