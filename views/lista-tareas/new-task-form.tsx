// Formulario «Nueva tarea» (Parte 5, C7; boceto de docs/ux/bocetos-widgets.md). Componente de presentación:
// valida en el momento para que los errores digan qué hacer (criterio UX de la Parte 5) y entrega los datos;
// quien lo usa llama a crear_tarea. Los límites repiten los del contrato (título 1–120, descripción 1000).
import { useState, type SyntheticEvent } from "react";

export interface NuevaTarea {
  readonly titulo: string;
  readonly prioridad: "baja" | "media" | "alta";
  readonly fecha_limite?: string;
  readonly descripcion?: string;
}

export interface NewTaskFormProps {
  readonly onSubmit: (datos: NuevaTarea) => void;
  readonly onCancel: () => void;
  readonly error: string | undefined;
  readonly enviando: boolean;
}

const MAX_TITULO = 120;
const MAX_DESCRIPCION = 1000;
const PRIORIDADES = [
  ["baja", "Baja"],
  ["media", "Media"],
  ["alta", "Alta"],
] as const;

export function NewTaskForm({ onSubmit, onCancel, error, enviando }: NewTaskFormProps) {
  const [titulo, setTitulo] = useState("");
  const [tocado, setTocado] = useState(false);
  const [prioridad, setPrioridad] = useState<NuevaTarea["prioridad"]>("media");
  const [fecha, setFecha] = useState("");
  const [descripcion, setDescripcion] = useState("");

  const tituloLimpio = titulo.trim();
  const tituloVacio = tituloLimpio === "";

  const enviar = (evento: SyntheticEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (tituloVacio || enviando) return;
    onSubmit({
      titulo: tituloLimpio,
      prioridad,
      ...(fecha === "" ? {} : { fecha_limite: fecha }),
      ...(descripcion === "" ? {} : { descripcion }),
    });
  };

  return (
    <form className="lt-formulario" aria-label="Nueva tarea" onSubmit={enviar}>
      <label className="lt-campo">
        <span>Título *</span>
        <input
          value={titulo}
          maxLength={MAX_TITULO}
          required
          onChange={(e) => {
            setTitulo(e.target.value);
            setTocado(true);
          }}
        />
        <span className="lt-contador">{`${String(titulo.length)}/${String(MAX_TITULO)}`}</span>
      </label>
      {tocado && tituloVacio ? (
        <p className="lt-error-campo">El título no puede estar vacío.</p>
      ) : null}
      <fieldset className="lt-campo">
        <legend>Prioridad</legend>
        {PRIORIDADES.map(([valor, texto]) => (
          <label key={valor}>
            <input
              type="radio"
              name="prioridad"
              value={valor}
              checked={prioridad === valor}
              onChange={() => {
                setPrioridad(valor);
              }}
            />
            {texto}
          </label>
        ))}
      </fieldset>
      <label className="lt-campo">
        <span>Fecha límite</span>
        <input
          type="date"
          value={fecha}
          onChange={(e) => {
            setFecha(e.target.value);
          }}
        />
      </label>
      <label className="lt-campo">
        <span>Descripción</span>
        <textarea
          value={descripcion}
          maxLength={MAX_DESCRIPCION}
          onChange={(e) => {
            setDescripcion(e.target.value);
          }}
        />
        <span className="lt-contador">{`${String(descripcion.length)}/${String(MAX_DESCRIPCION)}`}</span>
      </label>
      <p className="lt-recordatorio">No incluyas datos personales de otras personas.</p>
      {error === undefined ? null : (
        <p role="alert" className="lt-aviso">
          {error}
        </p>
      )}
      <div className="lt-acciones">
        <button type="button" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" disabled={tituloVacio || enviando}>
          Crear tarea
        </button>
      </div>
    </form>
  );
}
