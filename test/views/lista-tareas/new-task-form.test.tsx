// @vitest-environment jsdom
// Parte 5, C7 (S8, criterio UX: «Crear una tarea en menos de 30 segundos»; «los errores dicen cómo
// resolverlos»). Boceto «Nueva tarea»: título con contador 0/120, prioridad (Media por defecto), fecha límite,
// descripción con contador 0/1000, recordatorio de datos de terceros (D1) y el botón desactivado con el
// título vacío. Componente de presentación: no llama a mcp-use.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewTaskForm } from "../../../views/lista-tareas/new-task-form.tsx";

afterEach(cleanup);

function pintar(props: { error?: string; enviando?: boolean } = {}) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  render(
    <NewTaskForm
      onSubmit={onSubmit}
      onCancel={onCancel}
      error={props.error}
      enviando={props.enviando ?? false}
      buscarClientes={() => Promise.resolve([])}
      listarPresupuestos={() => Promise.resolve([])}
      permitirEmpezar={false}
      dosEnMarcha={false}
    />,
  );
  return { onSubmit, onCancel };
}

const titulo = () => screen.getByLabelText<HTMLInputElement>(/^Título/);
const FECHA = "2026-12-05";
const fecha = () => screen.getByLabelText<HTMLInputElement>(/^Fecha límite/);
const crear = () => screen.getByRole<HTMLButtonElement>("button", { name: "Crear" });

describe("C7: formulario «Nueva tarea»", () => {
  it("muestra los campos del boceto, con Media marcada por defecto", () => {
    pintar();

    expect(titulo().maxLength).toBe(120);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Media" }).checked).toBe(true);
    expect(screen.getByRole("radio", { name: "Baja" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "Alta" })).toBeDefined();
    expect(fecha().type).toBe("date");
    expect(screen.getByLabelText<HTMLTextAreaElement>(/^Descripción/).maxLength).toBe(1000);
  });

  it("recuerda no incluir datos personales de otras personas (D1)", () => {
    pintar();

    expect(screen.getByText("No incluyas datos personales de otras personas.")).toBeDefined();
  });

  it("los contadores avisan de cuánto queda", () => {
    pintar();
    expect(screen.getByText("0/120")).toBeDefined();
    expect(screen.getByText("0/1000")).toBeDefined();

    fireEvent.change(titulo(), { target: { value: "Comprar pan" } });

    expect(screen.getByText("11/120")).toBeDefined();
  });

  it("con el título vacío o solo con espacios, el botón está desactivado", () => {
    pintar();
    fireEvent.change(fecha(), { target: { value: FECHA } });
    expect(crear().disabled).toBe(true);

    fireEvent.change(titulo(), { target: { value: "   " } });
    expect(crear().disabled).toBe(true);

    fireEvent.change(titulo(), { target: { value: "Comprar pan" } });
    expect(crear().disabled).toBe(false);
  });

  it("sin fecha límite el botón está desactivado, aunque haya título (es obligatoria)", () => {
    pintar();

    fireEvent.change(titulo(), { target: { value: "Comprar pan" } });
    expect(crear().disabled).toBe(true);

    fireEvent.change(fecha(), { target: { value: FECHA } });
    expect(crear().disabled).toBe(false);
  });

  it("marca con asterisco título, prioridad y fecha límite, y no ofrece Crear y empezar", () => {
    pintar();

    expect(screen.getByRole("group", { name: "Prioridad *" })).toBeDefined();
    expect(screen.getByLabelText("Fecha límite *")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Crear y empezar" })).toBeNull();
  });

  it("si se borra el título después de escribirlo, dice qué falta junto al campo", () => {
    pintar();

    fireEvent.change(titulo(), { target: { value: "Comprar" } });
    fireEvent.change(titulo(), { target: { value: "" } });

    expect(screen.getByText("El título no puede estar vacío.")).toBeDefined();
  });

  it("al crear envía los datos escritos, con el título recortado y sin los campos vacíos", () => {
    const { onSubmit } = pintar();

    fireEvent.change(titulo(), { target: { value: "  Comprar pan  " } });
    fireEvent.click(screen.getByRole("radio", { name: "Alta" }));
    fireEvent.change(fecha(), { target: { value: FECHA } });
    fireEvent.click(crear());

    expect(onSubmit).toHaveBeenCalledWith(
      { titulo: "Comprar pan", prioridad: "alta", fecha_limite: FECHA },
      false,
    );
  });

  it("incluye la descripción cuando se escribe", () => {
    const { onSubmit } = pintar();

    fireEvent.change(titulo(), { target: { value: "Comprar pan" } });
    fireEvent.change(fecha(), { target: { value: FECHA } });
    fireEvent.change(screen.getByLabelText(/^Descripción/), { target: { value: "Integral" } });
    fireEvent.click(crear());

    expect(onSubmit).toHaveBeenCalledWith(
      { titulo: "Comprar pan", prioridad: "media", fecha_limite: FECHA, descripcion: "Integral" },
      false,
    );
  });

  it("muestra el error del servidor como aviso", () => {
    pintar({ error: "Has llegado al máximo de 500 tareas." });

    expect(screen.getByRole("alert").textContent).toBe("Has llegado al máximo de 500 tareas.");
  });

  it("mientras se envía, el botón está desactivado", () => {
    pintar({ enviando: true });
    fireEvent.change(titulo(), { target: { value: "Comprar pan" } });
    fireEvent.change(fecha(), { target: { value: FECHA } });

    expect(crear().disabled).toBe(true);
  });

  it("«Cancelar» avisa sin enviar nada", () => {
    const { onSubmit, onCancel } = pintar();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
