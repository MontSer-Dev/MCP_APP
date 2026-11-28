// El formulario «Nueva tarea» es único para «Mis tareas» y «Mi trabajo», pero cada widget solo puede importar de
// su propia carpeta (views-self-contained.test.ts): por eso el componente y su hoja de estilos existen en las dos.
// Esta prueba impide que las copias se separen: si cambia una, tiene que cambiar la otra igual.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (widget: string, fichero: string): string =>
  readFileSync(new URL(`../../views/${widget}/${fichero}`, import.meta.url), "utf8");

describe("formulario Nueva tarea único", () => {
  it.each(["new-task-form.tsx", "new-task-form.css"])(
    "%s es idéntico en lista-tareas y mi-trabajo",
    (fichero) => {
      expect(leer("lista-tareas", fichero)).toBe(leer("mi-trabajo", fichero));
    },
  );
});
