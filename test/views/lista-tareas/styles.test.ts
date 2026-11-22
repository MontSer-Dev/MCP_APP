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

// Petición del usuario (L13, opción C): en el tema claro, la prioridad y «✓ Hecha» van en etiquetas con
// fondo de color suave y texto oscuro del mismo tono. El contraste de cada pareja se calcula aquí con la
// fórmula de WCAG 2.2 y tiene que llegar a 4,5:1 (nivel AA para texto normal).
function luminancia(hex: string): number {
  const canales = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = canales.map((v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [clara, oscura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return ((clara ?? 0) + 0.05) / ((oscura ?? 0) + 0.05);
}

function valorDe(variable: string): string {
  const inicio = CSS.indexOf(`${variable}:`);
  expect(inicio, variable).toBeGreaterThanOrEqual(0);
  const valor = CSS.slice(inicio + variable.length + 1, CSS.indexOf(";", inicio)).trim();
  expect(valor, variable).toMatch(/^#[0-9a-f]{6}$/i);
  return valor;
}

describe("C8: etiquetas de color en el tema claro", () => {
  const CLARO = ':root:not([data-theme="dark"])';

  it.each(["alta", "media", "baja", "hecha"])(
    "la etiqueta %s tiene un texto con contraste de al menos 4,5:1 sobre su fondo",
    (nombre) => {
      const tinta = valorDe(`--lt-${nombre}-tinta`);
      const fondo = valorDe(`--lt-${nombre}-fondo`);

      expect(contraste(tinta, fondo)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each([
    ['[data-prioridad="alta"]', "alta"],
    ['[data-prioridad="media"]', "media"],
    ['[data-prioridad="baja"]', "baja"],
    ['[data-estado="completada"]', "hecha"],
  ])("en el tema claro, %s se pinta como etiqueta con sus colores", (selector, nombre) => {
    // La última regla con este selector es la de los colores (la primera es la forma común de etiqueta).
    const inicio = CSS.lastIndexOf(`${CLARO} .lt-dato${selector}`);
    expect(inicio, selector).toBeGreaterThanOrEqual(0);
    const regla = CSS.slice(inicio, CSS.indexOf("}", inicio));
    expect(regla).toContain(`background: var(--lt-${nombre}-fondo)`);
    expect(regla).toContain(`color: var(--lt-${nombre}-tinta)`);
  });
});

// Petición del usuario tras la prueba manual (L9): «la parte de Crear tarea, se ve muy mal. Puedes ajustarlo
// para que la UX, salga más amigable y atrativo». Boceto «Nueva tarea»: tarjeta, etiqueta encima del campo con
// el contador a la derecha, prioridad en fila, recordatorio con ⓘ y «Crear tarea» como acción principal.
function regla(selector: string): string {
  const inicio = CSS.indexOf(`${selector} {`);
  expect(inicio, selector).toBeGreaterThanOrEqual(0);
  return CSS.slice(inicio, CSS.indexOf("}", inicio));
}

describe("estilos del formulario «Nueva tarea»", () => {
  it("el formulario es una tarjeta con borde y fondo de las variables", () => {
    const tarjeta = regla(".lt-formulario");
    expect(tarjeta).toContain("border: 1px solid var(--lt-borde)");
    expect(tarjeta).toContain("background: var(--lt-fondo-control)");
  });

  it("cada campo pone la etiqueta encima y el contador a la derecha", () => {
    expect(regla(".lt-campo")).toContain("grid-template-areas:");
    expect(regla(".lt-contador")).toContain("grid-area: contador");
  });

  it("los campos de texto tienen fondo, borde y foco visible", () => {
    const campos = regla(".lt-formulario input,\n.lt-formulario textarea");
    expect(campos).toContain("background: var(--lt-fondo-campo)");
    expect(campos).toContain("border: 1px solid var(--lt-borde-campo)");
    expect(CSS).toContain(".lt-formulario input:focus-visible");
  });

  it("«Crear tarea» es la acción principal, con colores de variables y contraste suficiente", () => {
    const principal = regla('.lt-formulario button[type="submit"]');
    expect(principal).toContain("background: var(--lt-primario)");
    expect(principal).toContain("color: var(--lt-primario-texto)");
    for (const tema of ["claro", "oscuro"] as const) {
      const fondo = valorDeTema(`--lt-primario`, tema);
      const texto = valorDeTema(`--lt-primario-texto`, tema);
      expect(contraste(texto, fondo), tema).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("el recordatorio de datos de terceros lleva el icono ⓘ", () => {
    expect(regla(".lt-recordatorio::before")).toContain('content: "ⓘ "');
  });
});

// Respaldo de una variable en el bloque :root (claro) o [data-theme="dark"] (oscuro).
function valorDeTema(variable: string, tema: "claro" | "oscuro"): string {
  const bloque = tema === "claro" ? ":root {" : '[data-theme="dark"] {';
  const inicio = CSS.indexOf(bloque);
  const cuerpo = CSS.slice(inicio, CSS.indexOf("}", inicio));
  const linea = cuerpo
    .split(String.fromCharCode(10))
    .find((l) => l.trim().startsWith(`${variable}:`));
  const respaldo = /#[0-9a-f]{6}/i.exec(linea ?? "")?.[0];
  if (respaldo === undefined) throw new Error(`sin respaldo para ${variable} en el tema ${tema}`);
  return respaldo;
}
