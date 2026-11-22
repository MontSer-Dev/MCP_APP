// Lista de tareas del widget (Parte 4, prueba 4; boceto de docs/ux/bocetos-widgets.md). Componente de
// presentación: recibe los datos por props y avisa de los cambios de filtro; no llama a mcp-use. Todo el
// texto se muestra con JSX, que React escapa; nunca se inyecta HTML (ADR-003).
import type { ReactNode } from "react";
import type { Filtros, TareaPublica } from "./types.ts";

export interface TaskListProps {
  readonly tareas: readonly TareaPublica[];
  readonly total: number;
  readonly filtros: Filtros;
  readonly onFiltrosChange: (filtros: Filtros) => void;
  // Lo que va entre la cabecera y la lista (Parte 5: «+ Nueva tarea» y su formulario).
  readonly debajoDeCabecera?: ReactNode;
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

// Cuatro celdas siempre, aunque estén vacías, para que las columnas queden alineadas (styles.css).
function TaskRow({ tarea }: { readonly tarea: TareaPublica }) {
  const hecha = tarea.estado === "completada";
  return (
    <li className={hecha ? "lt-fila lt-fila-hecha" : "lt-fila"}>
      {/* <bdi> aísla la dirección del texto: un carácter como U+202E no altera el resto de la fila. */}
      <bdi className="lt-titulo">{tarea.titulo}</bdi>
      <span className="lt-dato" data-prioridad={tarea.prioridad}>
        {PRIORIDAD[tarea.prioridad]}
      </span>
      <span className="lt-dato">
        {tarea.fecha_limite === null ? null : `📅 ${fecha(tarea.fecha_limite)}`}
      </span>
      <span className="lt-dato" data-estado={tarea.estado}>
        {hecha ? "✓ Hecha" : null}
      </span>
    </li>
  );
}

function resumen(mostradas: number, total: number): string {
  const base = `Mostrando ${String(mostradas)} de ${String(total)}`;
  return mostradas < total ? `${base}. Filtra por estado o prioridad para ver el resto.` : base;
}

// El valor vacío de cada lista desplegable significa «Todas»: ese filtro no se envía. Los valores solo
// pueden ser los de las opciones de abajo, que repiten las listas cerradas del contrato.
function nuevosFiltros(estado: string, prioridad: string): Filtros {
  return {
    ...(estado === "" ? {} : { estado: estado as NonNullable<Filtros["estado"]> }),
    ...(prioridad === "" ? {} : { prioridad: prioridad as NonNullable<Filtros["prioridad"]> }),
  };
}

export function TaskList({
  tareas,
  total,
  filtros,
  onFiltrosChange,
  debajoDeCabecera,
}: TaskListProps) {
  const cambiarEstado = (valor: string) => {
    onFiltrosChange(nuevosFiltros(valor, filtros.prioridad ?? ""));
  };
  const cambiarPrioridad = (valor: string) => {
    onFiltrosChange(nuevosFiltros(filtros.estado ?? "", valor));
  };

  return (
    <section className="lt">
      <header className="lt-cabecera">
        <h2>Mis tareas</h2>
        <div className="lt-filtros">
          <label>
            Estado{" "}
            <select
              value={filtros.estado ?? ""}
              onChange={(e) => {
                cambiarEstado(e.target.value);
              }}
            >
              <option value="">Todas</option>
              <option value="pendiente">Pendientes</option>
              <option value="completada">Completadas</option>
            </select>
          </label>{" "}
          <label>
            Prioridad{" "}
            <select
              value={filtros.prioridad ?? ""}
              onChange={(e) => {
                cambiarPrioridad(e.target.value);
              }}
            >
              <option value="">Todas</option>
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
            </select>
          </label>
        </div>
      </header>
      {debajoDeCabecera}
      {tareas.length === 0 ? (
        <p className="lt-vacio">No hay tareas que mostrar con estos filtros.</p>
      ) : (
        <ul className="lt-lista" aria-label="Tareas">
          {tareas.map((tarea) => (
            <TaskRow key={tarea.id} tarea={tarea} />
          ))}
        </ul>
      )}
      <p className="lt-pie">{resumen(tareas.length, total)}</p>
    </section>
  );
}
