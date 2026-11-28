// Tareas abiertas del técnico (D13): búsqueda por título, las recientes primero y, por tarea, un botón Empezar y
// un botón Completar. Completar solo se activa si la tarea se ha empezado alguna vez (el servidor lo exige también).
// El servidor las envía de la más antigua a la más reciente; aquí se invierte el orden. Con dos tareas en
// marcha (D7) Empezar queda desactivado y se explica por qué. El título es dato no fiable: solo JSX.
import { useState } from "react";
import { normalizar } from "./elapsed.ts";
import type { MiTrabajoTarea } from "./types.ts";

export const AVISO_DOS_EN_MARCHA =
  "Ya tienes dos tareas en marcha. Para una antes de empezar otra.";

export const AVISO_SIN_EMPEZAR = "Empieza la tarea antes de completarla.";

export interface OpenTasksProps {
  readonly tareas: readonly MiTrabajoTarea[];
  readonly total: number;
  // Tareas con cronómetro abierto: no se pueden empezar otra vez.
  readonly enMarcha: ReadonlySet<string>;
  readonly dosEnMarcha: boolean;
  readonly onEmpezar: (tarea: MiTrabajoTarea) => void;
  readonly onCompletar: (tarea: MiTrabajoTarea) => void;
  readonly ocupadas: ReadonlySet<string>;
}

export function OpenTasks({
  tareas,
  total,
  enMarcha,
  dosEnMarcha,
  onEmpezar,
  onCompletar,
  ocupadas,
}: OpenTasksProps) {
  const [busqueda, setBusqueda] = useState("");
  const aguja = normalizar(busqueda.trim());
  const visibles = [...tareas]
    .reverse()
    .filter((tarea) => !enMarcha.has(tarea.id))
    .filter((tarea) => aguja === "" || normalizar(tarea.titulo).includes(aguja));

  return (
    <section className="mt-bloque" aria-labelledby="mt-abiertas">
      <h3 id="mt-abiertas">Mis tareas abiertas</h3>
      <label className="mt-campo">
        <span>Buscar tarea</span>
        <input
          type="search"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value);
          }}
        />
      </label>
      {dosEnMarcha ? <p className="mt-aviso-limite">{AVISO_DOS_EN_MARCHA}</p> : null}
      {visibles.length === 0 ? (
        <p className="mt-vacio">No hay tareas abiertas que mostrar.</p>
      ) : (
        <ul className="mt-lista" aria-label="Tareas abiertas">
          {visibles.map((tarea) => (
            <li key={tarea.id} className="mt-fila">
              <button
                type="button"
                className="mt-boton mt-boton-empezar"
                aria-label={`Empezar ${tarea.titulo}`}
                disabled={dosEnMarcha || ocupadas.has(tarea.id)}
                onClick={() => {
                  onEmpezar(tarea);
                }}
              >
                ▶ Empezar
              </button>
              <button
                type="button"
                className="mt-boton mt-boton-completar"
                aria-label={`Completar ${tarea.titulo}`}
                title={tarea.empezada ? undefined : AVISO_SIN_EMPEZAR}
                disabled={!tarea.empezada || ocupadas.has(tarea.id)}
                onClick={() => {
                  onCompletar(tarea);
                }}
              >
                ✔ Completar
              </button>
              <span className="mt-titulo">
                <bdi>{tarea.titulo}</bdi>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-dato">
        {tareas.length < total
          ? `Mostrando ${String(tareas.length)} de ${String(total)}. Busca por título para ver otras.`
          : `Mostrando ${String(tareas.length)} de ${String(total)}.`}
      </p>
    </section>
  );
}
