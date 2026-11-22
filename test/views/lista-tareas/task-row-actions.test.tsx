// @vitest-environment jsdom
// Parte 5, C8 (S8; boceto «Lista de tareas»): completar con la casilla y edición en línea. Al pulsar el título
// (o Enter sobre él, porque es un botón) los campos se vuelven editables con «Guardar» y «Cancelar»; Esc
// cancela. Solo se envían los campos que cambian. Componente de presentación: avisa con callbacks.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskList } from "../../../views/lista-tareas/task-list.tsx";
import type { TareaPublica } from "../../../views/lista-tareas/types.ts";

afterEach(cleanup);

const PENDIENTE: TareaPublica = {
  id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde1",
  titulo: "Comprar pan",
  descripcion: null,
  prioridad: "media",
  estado: "pendiente",
  fecha_limite: "2026-12-05",
  creada_en: "2026-11-22T10:00:00.000Z",
  actualizada_en: "2026-11-22T10:00:00.000Z",
};
const HECHA: TareaPublica = {
  ...PENDIENTE,
  id: "3f2b8c1e-abcd-4abc-8abc-abcdefabcde2",
  titulo: "Llamar al proveedor ficticio",
  estado: "completada",
};

function pintar() {
  const onCompletar = vi.fn();
  const onEditar = vi.fn();
  render(
    <TaskList
      tareas={[PENDIENTE, HECHA]}
      total={2}
      filtros={{}}
      onFiltrosChange={vi.fn()}
      onCompletar={onCompletar}
      onEditar={onEditar}
    />,
  );
  return { onCompletar, onEditar };
}

describe("C8: completar con la casilla", () => {
  it("cada fila tiene una casilla que refleja su estado", () => {
    pintar();

    expect(
      screen.getByRole<HTMLInputElement>("checkbox", { name: "Completada: Comprar pan" }).checked,
    ).toBe(false);
    expect(
      screen.getByRole<HTMLInputElement>("checkbox", {
        name: "Completada: Llamar al proveedor ficticio",
      }).checked,
    ).toBe(true);
  });

  it("marcar la casilla pide completar; desmarcarla, volver a pendiente", () => {
    const { onCompletar } = pintar();

    fireEvent.click(screen.getByRole("checkbox", { name: "Completada: Comprar pan" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Completada: Llamar al proveedor ficticio" }),
    );

    expect(onCompletar).toHaveBeenNthCalledWith(1, PENDIENTE, "completada");
    expect(onCompletar).toHaveBeenNthCalledWith(2, HECHA, "pendiente");
  });
});

describe("C8: edición en línea", () => {
  function editarComprarPan() {
    fireEvent.click(screen.getByRole("button", { name: "Editar: Comprar pan" }));
  }

  it("pulsar el título abre los campos con los valores actuales", () => {
    pintar();

    editarComprarPan();

    expect(screen.getByLabelText<HTMLInputElement>("Título de la tarea").value).toBe("Comprar pan");
    expect(screen.getByLabelText<HTMLSelectElement>("Prioridad de la tarea").value).toBe("media");
    expect(screen.getByLabelText<HTMLInputElement>("Fecha límite de la tarea").value).toBe(
      "2026-12-05",
    );
  });

  it("«Guardar» envía solo los campos que cambian", () => {
    const { onEditar } = pintar();
    editarComprarPan();

    fireEvent.change(screen.getByLabelText("Título de la tarea"), {
      target: { value: "Comprar pan integral" },
    });
    fireEvent.change(screen.getByLabelText("Prioridad de la tarea"), { target: { value: "alta" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(onEditar).toHaveBeenCalledWith(PENDIENTE, {
      titulo: "Comprar pan integral",
      prioridad: "alta",
    });
  });

  it("vaciar la fecha la envía como null", () => {
    const { onEditar } = pintar();
    editarComprarPan();

    fireEvent.change(screen.getByLabelText("Fecha límite de la tarea"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(onEditar).toHaveBeenCalledWith(PENDIENTE, { fecha_limite: null });
  });

  it("sin cambios, «Guardar» no envía nada y cierra la edición", () => {
    const { onEditar } = pintar();
    editarComprarPan();

    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(onEditar).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Título de la tarea")).toBeNull();
  });

  it("con el título vacío, «Guardar» está desactivado y dice qué falta", () => {
    pintar();
    editarComprarPan();

    fireEvent.change(screen.getByLabelText("Título de la tarea"), { target: { value: "  " } });

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Guardar" }).disabled).toBe(true);
    expect(screen.getByText("El título no puede estar vacío.")).toBeDefined();
  });

  it("«Cancelar» y la tecla Esc cierran sin enviar", () => {
    const { onEditar } = pintar();
    editarComprarPan();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Título de la tarea")).toBeNull();

    editarComprarPan();
    fireEvent.keyDown(screen.getByLabelText("Título de la tarea"), { key: "Escape" });

    expect(screen.queryByLabelText("Título de la tarea")).toBeNull();
    expect(onEditar).not.toHaveBeenCalled();
  });
});
