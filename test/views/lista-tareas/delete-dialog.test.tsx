// @vitest-environment jsdom
// Parte 5, C9 (prueba 5; S8: «borrar pide confirmación clara»). Boceto «¿Borrar esta tarea?»: muestra el título
// como texto para comprobar que es la correcta, el foco empieza en «Cancelar» y Esc cancela. Componente de
// presentación: no llama a mcp-use.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteDialog } from "../../../views/lista-tareas/delete-dialog.tsx";

afterEach(cleanup);

function pintar(titulo = "Comprar pan") {
  const onConfirmar = vi.fn();
  const onCancelar = vi.fn();
  render(<DeleteDialog titulo={titulo} onConfirmar={onConfirmar} onCancelar={onCancelar} />);
  return { onConfirmar, onCancelar };
}

describe("C9: diálogo de confirmación de borrado", () => {
  it("es un diálogo modal con el título de la tarea y lo que va a pasar", () => {
    pintar();

    const dialogo = screen.getByRole("dialog", { name: "¿Borrar esta tarea?" });
    expect(dialogo.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Comprar pan")).toBeDefined();
    expect(screen.getByText("La tarea desaparecerá de tu lista.")).toBeDefined();
  });

  it("el foco empieza en «Cancelar»", () => {
    pintar();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
  });

  it("«Cancelar» y la tecla Esc cancelan sin confirmar", () => {
    const { onConfirmar, onCancelar } = pintar();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onCancelar).toHaveBeenCalledTimes(2);
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("«Borrar tarea» confirma", () => {
    const { onConfirmar, onCancelar } = pintar();

    fireEvent.click(screen.getByRole("button", { name: "Borrar tarea" }));

    expect(onConfirmar).toHaveBeenCalledTimes(1);
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it("un título con HTML se muestra como texto, aislado en <bdi>", () => {
    const titulo = "<img src=x onerror=alert(1)>";
    pintar(titulo);

    expect(screen.getByText(titulo).tagName).toBe("BDI");
    expect(screen.getByRole("dialog").querySelector("img")).toBeNull();
  });
});
