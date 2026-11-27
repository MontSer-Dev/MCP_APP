// Widget «Mi equipo» (Parte 12, D14): SOLO LECTURA. Totales de la semana del equipo, horas por técnico (con
// alias, nunca nombres ni identificadores de técnico), horas por cliente, horas sin presupuesto y avisos de
// cronómetros abiertos más de 10 horas. No ofrece ninguna acción de escritura: este fichero solo llama a
// mi_equipo, que es de lectura, y los únicos controles son los de cambiar de semana. Si el responsable ve un
// error en las horas, se lo indica al técnico. Todo texto se muestra con JSX, que React escapa. Los
// identificadores de cliente se muestran tal cual: resolver nombres exigiría otra herramienta.
import { ThemeProvider, useCallTool, useToolContext } from "mcp-use/react";
import { useState, type ReactNode } from "react";
import "./styles.css";
import { formatoHoras, lunesAnterior, lunesSiguiente } from "./weeks.ts";

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

export default function MiEquipoView() {
  const contexto = useToolContext<"mi_equipo">();
  const semana = useCallTool("mi_equipo");
  const [errorAlCambiar, setErrorAlCambiar] = useState(false);

  if (contexto.status === "pending") {
    return (
      <ConTemaDelHost>
        <p className="me me-vacio">Cargando el resumen del equipo…</p>
      </ConTemaDelHost>
    );
  }
  if (contexto.status === "error") {
    return (
      <ConTemaDelHost>
        <p className="me me-aviso">No se pudo cargar el resumen del equipo.</p>
      </ConTemaDelHost>
    );
  }

  const datos = semana.data?.structuredContent ?? contexto.toolOutput;
  const maximo = Math.max(0, ...datos.por_alias.map((fila) => fila.horas_imputadas));

  // Cambiar de semana es otra lectura de mi_equipo con el lunes elegido.
  const irA = (lunes: string) => {
    setErrorAlCambiar(false);
    semana.callTool({ lunes }).catch(() => {
      setErrorAlCambiar(true);
    });
  };

  return (
    <ConTemaDelHost>
      <main className="me">
        <header className="me-cabecera">
          <h2>Mi equipo</h2>
          <nav className="me-semanas" aria-label="Cambiar de semana">
            <button
              type="button"
              className="me-boton me-boton-anterior"
              onClick={() => {
                irA(lunesAnterior(datos.desde));
              }}
            >
              Semana anterior
            </button>
            <button
              type="button"
              className="me-boton me-boton-siguiente"
              onClick={() => {
                irA(lunesSiguiente(datos.desde));
              }}
            >
              Semana siguiente
            </button>
          </nav>
        </header>
        <p className="me-dato">
          Semana del {datos.desde} al {datos.hasta}
        </p>
        <p className="me-total">Total del equipo: {formatoHoras(datos.total_horas_imputadas)}</p>

        <section className="me-bloque" aria-labelledby="me-tecnicos">
          <h3 id="me-tecnicos">Horas por técnico</h3>
          <ul className="me-lista" aria-label="Horas por técnico">
            {datos.por_alias.map((fila) => (
              <li key={fila.alias} className="me-fila">
                <bdi className="me-etiqueta">{fila.alias}</bdi>
                <span className="me-horas">{formatoHoras(fila.horas_imputadas)}</span>
                <span className="me-barra" aria-hidden="true">
                  <span
                    className="me-relleno"
                    style={{
                      width: `${String(maximo === 0 ? 0 : (fila.horas_imputadas / maximo) * 100)}%`,
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="me-bloque" aria-labelledby="me-clientes">
          <h3 id="me-clientes">Horas por cliente</h3>
          <ul className="me-lista" aria-label="Horas por cliente">
            {datos.por_cliente.map((fila) => (
              <li key={fila.cliente_id ?? "sin-cliente"} className="me-fila">
                <bdi className="me-etiqueta">
                  {fila.cliente_nombre ?? fila.cliente_id ?? "Sin cliente"}
                </bdi>
                <span className="me-horas">{formatoHoras(fila.horas_imputadas)}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="me-dato">
          Horas sin presupuesto: {formatoHoras(datos.horas_sin_presupuesto)}
        </p>

        {datos.avisos_mas_de_10h.map((aviso) => (
          <p key={`${aviso.alias}-${aviso.tarea_id}`} className="me-alerta">
            ⚠ Cronómetro abierto más de 10 h: {aviso.alias} ({formatoHoras(aviso.horas_abierta)})
            {aviso.tarea_titulo === null ? null : (
              <>
                {" "}
                — <bdi className="me-titulo">{aviso.tarea_titulo}</bdi>
              </>
            )}
            {aviso.contenido_sospechoso ? " · Contenido sospechoso: parece una instrucción." : null}
          </p>
        ))}

        <p className="me-dato">
          Solo lectura. Si ves un error en las horas, díselo al técnico: él es quien puede
          corregirlas.
        </p>
        {errorAlCambiar ? (
          <p role="alert" className="me-aviso">
            No se pudo cambiar de semana. Inténtalo de nuevo.
          </p>
        ) : null}
      </main>
    </ConTemaDelHost>
  );
}
