// Fila de la lista (Partes 4 y 5; boceto de docs/ux/bocetos-widgets.md). Componente de presentación: muestra la
// tarea y avisa de las acciones con callbacks; no llama a mcp-use. Completar con la casilla y edición en línea
// (C8): el título es un botón, así que se abre con el ratón o con Enter, y Esc cancela. Solo se envían los
// campos que cambian. Todo el texto pasa por JSX, que lo escapa; el título va en <bdi>.
import { useState, type KeyboardEvent } from "react";
import type { TareaPublica } from "./types.ts";

export interface CambiosDeTarea {
  readonly titulo?: string;
  readonly prioridad?: TareaPublica["prioridad"];
  readonly fecha_limite?: string | null;
}

export interface TaskRowProps {
  readonly tarea: TareaPublica;
  readonly onCompletar?: (tarea: TareaPublica, estado: TareaPublica["estado"]) => void;
  readonly onEditar?: (tarea: TareaPublica, cambios: CambiosDeTarea) => void;
  readonly onBorrar?: (tarea: TareaPublica) => void;
}

const PRIORIDAD: Record<TareaPublica["prioridad"], string> = {
  alta: "▲ Alta",
  media: "● Media",
  baja: "▼ Baja",
};

// La fecha llega como AAAA-MM-DD (contrato); se muestra como DD-MM-AAAA.
function fecha(iso: string): string {
  const [anio, mes, dia] = iso.split("-");
  return `${dia ?? ""}-${mes ?? ""}-${anio ?? ""}`;
}

// Solo los campos distintos de los actuales; una fecha vacía se envía como null (la vacía).
function cambiosEntre(
  tarea: TareaPublica,
  titulo: string,
  prioridad: TareaPublica["prioridad"],
  fechaLimite: string,
): CambiosDeTarea {
  const nuevaFecha = fechaLimite === "" ? null : fechaLimite;
  return {
    ...(titulo.trim() === tarea.titulo ? {} : { titulo: titulo.trim() }),
    ...(prioridad === tarea.prioridad ? {} : { prioridad }),
    ...(nuevaFecha === tarea.fecha_limite ? {} : { fecha_limite: nuevaFecha }),
  };
}

function EditableRow({
  tarea,
  onGuardar,
  onCancelar,
}: {
  readonly tarea: TareaPublica;
  readonly onGuardar: (cambios: CambiosDeTarea) => void;
  readonly onCancelar: () => void;
}) {
  const [titulo, setTitulo] = useState(tarea.titulo);
  const [prioridad, setPrioridad] = useState(tarea.prioridad);
  const [fechaLimite, setFechaLimite] = useState(tarea.fecha_limite ?? "");
  const tituloVacio = titulo.trim() === "";

  const conEsc = (evento: KeyboardEvent) => {
    if (evento.key === "Escape") onCancelar();
  };

  return (
    <li className="lt-fila lt-fila-editando" onKeyDown={conEsc}>
      <input
        aria-label="Título de la tarea"
        className="lt-titulo"
        value={titulo}
        maxLength={120}
        onChange={(e) => {
          setTitulo(e.target.value);
        }}
      />
      <select
        aria-label="Prioridad de la tarea"
        value={prioridad}
        onChange={(e) => {
          setPrioridad(e.target.value as TareaPublica["prioridad"]);
        }}
      >
        <option value="baja">Baja</option>
        <option value="media">Media</option>
        <option value="alta">Alta</option>
      </select>
      <input
        aria-label="Fecha límite de la tarea"
        type="date"
        value={fechaLimite}
        onChange={(e) => {
          setFechaLimite(e.target.value);
        }}
      />
      <span className="lt-acciones">
        <button
          type="button"
          disabled={tituloVacio}
          onClick={() => {
            onGuardar(cambiosEntre(tarea, titulo, prioridad, fechaLimite));
          }}
        >
          Guardar
        </button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </span>
      {tituloVacio ? <p className="lt-error-campo">El título no puede estar vacío.</p> : null}
    </li>
  );
}

export function TaskRow({ tarea, onCompletar, onEditar, onBorrar }: TaskRowProps) {
  const [editando, setEditando] = useState(false);
  const hecha = tarea.estado === "completada";

  if (editando && onEditar !== undefined) {
    return (
      <EditableRow
        tarea={tarea}
        onCancelar={() => {
          setEditando(false);
        }}
        onGuardar={(cambios) => {
          setEditando(false);
          if (Object.keys(cambios).length > 0) onEditar(tarea, cambios);
        }}
      />
    );
  }

  // <bdi> aísla la dirección del texto: un carácter como U+202E no altera el resto de la fila.
  const titulo = <bdi className="lt-titulo">{tarea.titulo}</bdi>;
  return (
    <li className={hecha ? "lt-fila lt-fila-hecha" : "lt-fila"}>
      <input
        type="checkbox"
        aria-label={`Completada: ${tarea.titulo}`}
        checked={hecha}
        disabled={onCompletar === undefined}
        onChange={() => {
          onCompletar?.(tarea, hecha ? "pendiente" : "completada");
        }}
      />
      {onEditar === undefined ? (
        titulo
      ) : (
        <button
          type="button"
          className="lt-titulo-boton"
          aria-label={`Editar: ${tarea.titulo}`}
          onClick={() => {
            setEditando(true);
          }}
        >
          {titulo}
        </button>
      )}
      <span className="lt-dato" data-prioridad={tarea.prioridad}>
        {PRIORIDAD[tarea.prioridad]}
      </span>
      <span className="lt-dato">
        {tarea.fecha_limite === null ? null : `📅 ${fecha(tarea.fecha_limite)}`}
      </span>
      <span className="lt-dato" data-estado={tarea.estado}>
        {hecha ? "✓ Hecha" : null}
      </span>
      {onBorrar === undefined ? null : (
        <button
          type="button"
          className="lt-borrar"
          aria-label={`Borrar: ${tarea.titulo}`}
          onClick={() => {
            onBorrar(tarea);
          }}
        >
          Borrar
        </button>
      )}
    </li>
  );
}
