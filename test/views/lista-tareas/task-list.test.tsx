// @vitest-environment jsdom
// Parte 4, prueba 4 del plan: «el widget muestra la lista y filtros por estado y prioridad». Boceto de
// docs/ux/bocetos-widgets.md («Lista de tareas»): prioridad y estado con icono y texto, «Mostrando X de
// Y», aviso del tope de 100 y lista vacía. Componente de presentación: sin hooks de mcp-use.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskList } from "../../../views/lista-tareas/task-list.tsx";
import type { Filtros, TareaPublica } from "../../../views/lista-tareas/types.ts";

afterEach(cleanup);

// Devuelve la fila pedida o falla con un mensaje claro (sin aserciones no nulas).
function fila(filas: HTMLElement[], indice: number): HTMLElement {
  const encontrada = filas[indice];
  if (encontrada === undefined) throw new Error(`No existe la fila ${String(indice)}`);
  return encontrada;
}

function tarea(cambios: Partial<TareaPublica>): TareaPublica {
  return {
    id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde1",
    titulo: "Tarea de ejemplo",
    descripcion: null,
    prioridad: "media",
    estado: "pendiente",
    fecha_limite: null,
    creada_en: "2026-11-22T10:00:00.000Z",
    actualizada_en: "2026-11-22T10:00:00.000Z",
    ...cambios,
  };
}

const TAREAS: TareaPublica[] = [
  tarea({
    id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde1",
    titulo: "Comprar pan",
    prioridad: "alta",
    fecha_limite: "2026-11-25",
  }),
  tarea({ id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde2", titulo: "Revisar presupuesto de ejemplo" }),
  tarea({
    id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde3",
    titulo: "Llamar al proveedor ficticio",
    prioridad: "baja",
    estado: "completada",
  }),
];

function pintar(props: { tareas?: TareaPublica[]; total?: number; filtros?: Filtros } = {}) {
  const tareas = props.tareas ?? TAREAS;
  return render(
    <TaskList
      tareas={tareas}
      total={props.total ?? tareas.length}
      filtros={props.filtros ?? {}}
      onFiltrosChange={vi.fn()}
    />,
  );
}

describe("prueba 4: el widget muestra la lista y los filtros", () => {
  it("muestra cada tarea con su título, su prioridad con icono y texto, y la fecha límite", () => {
    pintar();

    const filas = screen.getAllByRole("listitem");
    expect(filas).toHaveLength(3);
    expect(within(fila(filas, 0)).getByText("Comprar pan")).toBeDefined();
    expect(within(fila(filas, 0)).getByText("▲ Alta")).toBeDefined();
    expect(within(fila(filas, 0)).getByText("📅 25-11-2026")).toBeDefined();
    expect(within(fila(filas, 1)).getByText("● Media")).toBeDefined();
    expect(within(fila(filas, 2)).getByText("▼ Baja")).toBeDefined();
  });

  it("marca las tareas completadas con icono y texto", () => {
    pintar();

    const filas = screen.getAllByRole("listitem");
    expect(within(fila(filas, 2)).getByText("✓ Hecha")).toBeDefined();
    expect(within(fila(filas, 0)).queryByText("✓ Hecha")).toBeNull();
  });

  it("ofrece el filtro de estado con Pendientes, Completadas y Todas", () => {
    pintar({ filtros: { estado: "pendiente" } });

    const estado = screen.getByLabelText<HTMLSelectElement>("Estado");
    expect([...estado.options].map((opcion) => opcion.text)).toEqual([
      "Todas",
      "Pendientes",
      "Completadas",
    ]);
    expect(estado.value).toBe("pendiente");
  });

  it("ofrece el filtro de prioridad con Todas, Baja, Media y Alta", () => {
    pintar();

    const prioridad = screen.getByLabelText<HTMLSelectElement>("Prioridad");
    expect([...prioridad.options].map((opcion) => opcion.text)).toEqual([
      "Todas",
      "Baja",
      "Media",
      "Alta",
    ]);
    expect(prioridad.value).toBe("");
  });

  it("dice cuántas tareas muestra de cuántas hay", () => {
    pintar();

    expect(screen.getByText("Mostrando 3 de 3")).toBeDefined();
  });

  it("con más de 100 tareas avisa de cómo ver el resto", () => {
    pintar({ total: 230 });

    expect(
      screen.getByText("Mostrando 3 de 230. Filtra por estado o prioridad para ver el resto."),
    ).toBeDefined();
  });

  it("sin tareas muestra un mensaje en lugar de la lista", () => {
    pintar({ tareas: [] });

    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("No hay tareas que mostrar con estos filtros.")).toBeDefined();
  });
});

// C8 (S10): «los filtros funcionan con teclado» y «los lectores de pantalla entienden los controles».
describe("C8: teclado y lectores de pantalla", () => {
  it("los filtros son listas desplegables nativas que reciben el foco", () => {
    pintar();

    for (const nombre of ["Estado", "Prioridad"]) {
      const filtro = screen.getByLabelText<HTMLSelectElement>(nombre);
      filtro.focus();
      expect(document.activeElement).toBe(filtro);
      expect(filtro.tagName).toBe("SELECT");
      expect(filtro.disabled).toBe(false);
      expect(filtro.tabIndex).toBeGreaterThanOrEqual(0);
    }
  });

  it("la lista tiene un nombre que el lector de pantalla puede anunciar", () => {
    pintar();

    expect(screen.getByRole("list", { name: "Tareas" })).toBeDefined();
  });
});

// C8, petición del usuario (L13): la prioridad también lleva color (alta en rojo, media en naranja y baja
// en azul). El color se suma al icono y al texto: la información nunca depende solo del color.
describe("C8: color de la prioridad", () => {
  it.each([
    [0, "alta", "▲ Alta"],
    [1, "media", "● Media"],
    [2, "baja", "▼ Baja"],
  ] as const)(
    "la fila %i marca la prioridad %s y mantiene icono y texto",
    (indice, nivel, texto) => {
      pintar();

      const celda = within(fila(screen.getAllByRole("listitem"), indice)).getByText(texto);
      expect(celda.getAttribute("data-prioridad")).toBe(nivel);
    },
  );
});

// Petición del usuario (L13): «Cuando la tarea está hecha, que se vea en verde». El texto «✓ Hecha» se
// mantiene; el color se suma.
describe("C8: color de las tareas hechas", () => {
  it("marca «✓ Hecha» como estado completado", () => {
    pintar();

    const celda = within(fila(screen.getAllByRole("listitem"), 2)).getByText("✓ Hecha");
    expect(celda.getAttribute("data-estado")).toBe("completada");
  });
});
