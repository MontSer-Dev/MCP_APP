// Diálogo «¿Borrar esta tarea?» (Parte 5, C9; boceto de docs/ux/bocetos-widgets.md). Componente de
// presentación: muestra el título de la tarea como texto (en <bdi>) para comprobar que es la correcta; el foco
// empieza en «Cancelar», para que pulsar Enter por inercia no borre, y Esc cancela.
import { useEffect, useRef, type KeyboardEvent } from "react";

export interface DeleteDialogProps {
  readonly titulo: string;
  readonly onConfirmar: () => void;
  readonly onCancelar: () => void;
}

export function DeleteDialog({ titulo, onConfirmar, onCancelar }: DeleteDialogProps) {
  const cancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelar.current?.focus();
  }, []);

  const conEsc = (evento: KeyboardEvent) => {
    if (evento.key === "Escape") onCancelar();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lt-dialogo-borrar"
      className="lt-dialogo"
      onKeyDown={conEsc}
    >
      <h3 id="lt-dialogo-borrar">¿Borrar esta tarea?</h3>
      <p>
        «<bdi>{titulo}</bdi>»
      </p>
      <p>La tarea desaparecerá de tu lista.</p>
      <div className="lt-acciones">
        <button type="button" ref={cancelar} onClick={onCancelar}>
          Cancelar
        </button>
        <button type="button" className="lt-boton-peligro" onClick={onConfirmar}>
          Borrar tarea
        </button>
      </div>
    </div>
  );
}
