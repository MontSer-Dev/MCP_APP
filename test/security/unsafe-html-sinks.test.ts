// Parte 4 (C0). Criterio del plan: «Ningún uso de dangerouslySetInnerHTML ni de HTML sin sanear en el
// widget». ADR-003: «una prueba o regla falla si aparece en `views/`». El detector busca las vías por
// las que un texto se convierte en HTML activo; la prueba de recorrido lo aplica a todo `views/`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findUnsafeHtmlSinks } from "../../src/security/unsafe-html-sinks.ts";

describe("detector de HTML sin sanear", () => {
  it.each([
    ["dangerouslySetInnerHTML", "<p dangerouslySetInnerHTML={{ __html: titulo }} />"],
    ["innerHTML", "nodo.innerHTML = titulo;"],
    ["outerHTML", "nodo.outerHTML = titulo;"],
    ["insertAdjacentHTML", 'nodo.insertAdjacentHTML("beforeend", titulo);'],
    ["document.write", "document.write(titulo);"],
    // Avisos R1-sink-detector-gaps y R3-sink-detector-gaps de la revisión de la PR A.
    ["innerHTML", 'nodo["innerHTML"] = titulo;'],
    ["outerHTML", "nodo['outerHTML'] = titulo;"],
    ["srcdoc", "<iframe srcDoc={titulo} />"],
    ["setHTMLUnsafe", "nodo.setHTMLUnsafe(titulo);"],
    ["createContextualFragment", "rango.createContextualFragment(titulo);"],
    ["parseFromString", 'new DOMParser().parseFromString(titulo, "text/html");'],
    ["javascript: URL", '<a href="javascript:alert(1)">abrir</a>'],
  ])("detecta %s en %s", (sink, source) => {
    expect(findUnsafeHtmlSinks(source)).toEqual([sink]);
  });

  it("no marca el texto mostrado con JSX, que React escapa", () => {
    expect(findUnsafeHtmlSinks("<li>{tarea.titulo}</li>")).toEqual([]);
  });

  it("no marca la lectura de textContent", () => {
    expect(findUnsafeHtmlSinks("nodo.textContent = titulo;")).toEqual([]);
  });
});

const VIEWS = fileURLToPath(new URL("../../views", import.meta.url));

function viewSources(): string[] {
  return readdirSync(VIEWS, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx|js|jsx|html)$/.test(file))
    .map((file) => join(VIEWS, file));
}

describe("widgets sin HTML sin sanear", () => {
  // Aviso R3-views-walk-vacuous (revisión de la PR A): si views/ se moviera o renombrara, el recorrido
  // pasaría sin comprobar nada. Desde C4 la carpeta existe y tiene que revisarse al menos el widget.
  it("views/ existe y el recorrido revisa el widget de la lista", () => {
    expect(existsSync(VIEWS)).toBe(true);
    expect(viewSources().map((file) => file.replaceAll("\\", "/"))).toContainEqual(
      expect.stringMatching(/lista-tareas\/task-list\.tsx$/),
    );
  });

  it("ningún fichero de views/ usa una vía de HTML activo", () => {
    const hallazgos = viewSources().flatMap((file) =>
      findUnsafeHtmlSinks(readFileSync(file, "utf8")).map((sink) => `${file}: ${sink}`),
    );

    expect(hallazgos).toEqual([]);
  });
});
