// Lista de tareas del widget (Parte 4, prueba 4; boceto de docs/ux/bocetos-widgets.md). Componente de
// presentación: recibe los datos por props y avisa de los cambios de filtro; no llama a mcp-use. Todo el
// texto se muestra con JSX, que React escapa; nunca se inyecta HTML (ADR-003).
import type { Filtros, TareaPublica } from "./types.ts";

export interface TaskListProps {
  readonly tareas: readonly TareaPublica[];
  readonly total: number;
  readonly filtros: Filtros;
  readonly onFiltrosChange: (filtros: Filtros) => void;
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

function TaskRow({ tarea }: { readonly tarea: TareaPublica }) {
  return (
    <li>
      {/* <bdi> aísla la dirección del texto: un carácter como U+202E no altera el resto de la fila. */}
      <bdi>{tarea.titulo}</bdi> <span>{PRIORIDAD[tarea.prioridad]}</span>
      {tarea.fecha_limite === null ? null : <span> {`📅 ${fecha(tarea.fecha_limite)}`}</span>}
      {tarea.estado === "completada" ? <span> ✓ Hecha</span> : null}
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

export function TaskList({ tareas, total, filtros, onFiltrosChange }: TaskListProps) {
  const cambiarEstado = (valor: string) => {
    onFiltrosChange(nuevosFiltros(valor, filtros.prioridad ?? ""));
  };
  const cambiarPrioridad = (valor: string) => {
    onFiltrosChange(nuevosFiltros(filtros.estado ?? "", valor));
  };

  return (
    <section>
      <h2>Mis tareas</h2>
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
      {tareas.length === 0 ? (
        <p>No hay tareas que mostrar con estos filtros.</p>
      ) : (
        <ul>
          {tareas.map((tarea) => (
            <TaskRow key={tarea.id} tarea={tarea} />
          ))}
        </ul>
      )}
      <p>{resumen(tareas.length, total)}</p>
    </section>
  );
}
