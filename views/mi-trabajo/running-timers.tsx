// Cronómetros en marcha (D13): máximo dos, con el tiempo transcurrido (orientativo) y un botón Parar. Todo el
// texto se muestra con JSX, que React escapa; el título es dato no fiable y va aislado en <bdi> para que los
// caracteres de dirección no alteren el resto de la fila (ADR-003).
import { tiempoTranscurrido } from "./elapsed.ts";
import type { MiTrabajoCronometro } from "./types.ts";

export interface RunningTimersProps {
  readonly cronometros: readonly MiTrabajoCronometro[];
  readonly ahora: number;
  readonly onParar: (cronometro: MiTrabajoCronometro) => void;
  // Ids de las tareas con una escritura en curso.
  readonly ocupadas: ReadonlySet<string>;
}

export function RunningTimers({ cronometros, ahora, onParar, ocupadas }: RunningTimersProps) {
  return (
    <section className="mt-bloque" aria-labelledby="mt-en-marcha">
      <h3 id="mt-en-marcha">En marcha</h3>
      {cronometros.length === 0 ? (
        <p className="mt-vacio">No tienes ninguna tarea en marcha.</p>
      ) : (
        <ul className="mt-lista" aria-label="Cronómetros en marcha">
          {cronometros.map((cronometro) => (
            <li key={cronometro.sesion_id} className="mt-fila mt-fila-en-marcha">
              <span className="mt-tiempo">{tiempoTranscurrido(cronometro.inicio, ahora)}</span>
              <span className="mt-titulo">
                <bdi>{cronometro.titulo}</bdi>
                <span className="mt-dato">Desde las {cronometro.inicio_local}</span>
                {cronometro.revisar ? (
                  <span className="mt-revisar">⚠ Más de 10 h: revísalo</span>
                ) : null}
              </span>
              <button
                type="button"
                className="mt-boton"
                aria-label={`Parar ${cronometro.titulo}`}
                disabled={ocupadas.has(cronometro.tarea_id)}
                onClick={() => {
                  onParar(cronometro);
                }}
              >
                Parar
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-dato">
        Tiempo orientativo: la hora válida es la del servidor y se actualiza al empezar o parar.
      </p>
    </section>
  );
}
