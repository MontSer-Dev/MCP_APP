// Lista de tareas del widget (Parte 4, prueba 4; boceto de docs/ux/bocetos-widgets.md). Componente de
// presentación: recibe los datos por props y avisa de los cambios de filtro; no llama a mcp-use. Todo el
// texto se muestra con JSX, que React escapa; nunca se inyecta HTML (ADR-003).
import type { ReactNode } from "react";
import { TaskRow, type TaskRowProps } from "./task-row.tsx";
import type { Filtros, TareaPublica } from "./types.ts";

export interface TaskListProps {
  readonly tareas: readonly TareaPublica[];
  readonly total: number;
  readonly filtros: Filtros;
  readonly onFiltrosChange: (filtros: Filtros) => void;
  // Lo que va entre la cabecera y la lista (Parte 5: «+ Nueva tarea» y su formulario).
  readonly debajoDeCabecera?: ReactNode;
  // Acciones de cada fila (Parte 5): si faltan, la fila solo se muestra.
  readonly onCompletar?: TaskRowProps["onCompletar"];
  readonly onEditar?: TaskRowProps["onEditar"];
  readonly onBorrar?: TaskRowProps["onBorrar"];
  // Ids de las tareas con una escritura en curso.
  readonly ocupadas?: ReadonlySet<string>;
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
  onCompletar,
  onEditar,
  onBorrar,
  ocupadas,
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
            <TaskRow
              key={tarea.id}
              tarea={tarea}
              onCompletar={onCompletar}
              onEditar={onEditar}
              onBorrar={onBorrar}
              ocupada={ocupadas?.has(tarea.id) ?? false}
            />
          ))}
        </ul>
      )}
      <p className="lt-pie">{resumen(tareas.length, total)}</p>
    </section>
  );
}
