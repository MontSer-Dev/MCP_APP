// Widget «Resumen de tareas» (cierre de la Parte 13, D2): SOLO LECTURA. Recuento de tareas pendientes, completadas
// y vencidas, y su reparto por cliente, sin técnicos. No llama a ninguna herramienta: lo único que puede hacer es
// escribir un mensaje en el chat (useSendFollowUp) para pedir las horas de un cliente. El nombre del cliente es
// texto NO FIABLE: se muestra con JSX (React lo escapa) y, antes de meterlo en el mensaje, se le quitan las
// comillas y los saltos de línea para que no pueda cerrar la cita ni añadir instrucciones en otra línea.
import { ThemeProvider, useSendFollowUp, useToolContext } from "mcp-use/react";
import { useState, type ReactNode } from "react";
import "./styles.css";

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

const AVISO_INTRO = "He escrito la petición en el chat. Si no se ha enviado sola, pulsa Intro.";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARACTERES_PROHIBIDOS = /[«»"'`\r\n\t]/g;

function plural(cantidad: number, singular: string, pluralTexto: string): string {
  return `${String(cantidad)} ${cantidad === 1 ? singular : pluralTexto}`;
}

function promptDeHoras(clienteId: string, nombre: string | null): string {
  const limpio = nombre?.replace(CARACTERES_PROHIBIDOS, "").trim() ?? "";
  return limpio === ""
    ? `Consulta las horas de la última semana del cliente con id ${clienteId}.`
    : `Consulta las horas de la última semana del cliente «${limpio}» (id ${clienteId}).`;
}

export default function ResumenTareasView() {
  const contexto = useToolContext<"resumen_tareas">();
  const pedirAlModelo = useSendFollowUp();
  const [enviando, setEnviando] = useState<string | null>(null);
  // El host deja el mensaje escrito en la caja del chat y puede que no lo envíe solo: se avisa de que hay que pulsar Intro.
  const [pedidoEscrito, setPedidoEscrito] = useState(false);
  const [promptFallido, setPromptFallido] = useState<string | null>(null);

  if (contexto.status === "pending") {
    return (
      <ConTemaDelHost>
        <p className="rt rt-vacio">Cargando el resumen de tareas…</p>
      </ConTemaDelHost>
    );
  }
  if (contexto.status === "error") {
    return (
      <ConTemaDelHost>
        <p className="rt rt-aviso">No se pudo cargar el resumen de tareas.</p>
      </ConTemaDelHost>
    );
  }

  const datos = contexto.toolOutput;

  const pedirHoras = (clienteId: string, prompt: string) => {
    setPedidoEscrito(false);
    setPromptFallido(null);
    setEnviando(clienteId);
    pedirAlModelo({ prompt })
      .then(() => {
        setPedidoEscrito(true);
      })
      .catch(() => {
        setPromptFallido(prompt);
      })
      .finally(() => {
        setEnviando(null);
      });
  };

  return (
    <ConTemaDelHost>
      <main className="rt">
        <h2>Resumen de tareas</h2>
        <ul className="rt-lista">
          <li className="rt-tarjeta rt-tarjeta-pendientes">{`Pendientes: ${String(datos.pendientes)}`}</li>
          <li className="rt-tarjeta rt-tarjeta-completadas">{`Completadas: ${String(datos.completadas)}`}</li>
          <li className="rt-tarjeta rt-tarjeta-vencidas">{`Vencidas: ${String(datos.pendientes_vencidas)}`}</li>
        </ul>

        <h3>Por cliente</h3>
        {datos.por_cliente.length === 0 ? (
          <p className="rt-dato">No hay tareas todavía.</p>
        ) : (
          <ul className="rt-clientes" aria-label="Tareas por cliente">
            {datos.por_cliente.map((cliente, indice) => {
              const clienteId = cliente.cliente_id;
              const nombre =
                clienteId === null ? "Sin cliente" : (cliente.cliente_nombre ?? clienteId);
              const puedePedirHoras =
                clienteId !== null && !cliente.contenido_sospechoso && UUID_V4.test(clienteId);
              return (
                <li key={clienteId ?? `sin-cliente-${String(indice)}`} className="rt-fila">
                  <span className="rt-nombre">{nombre}</span>
                  <span className="rt-cuentas">
                    {`${plural(cliente.pendientes, "pendiente", "pendientes")} · ${plural(cliente.completadas, "completada", "completadas")}`}
                  </span>
                  {cliente.contenido_sospechoso ? (
                    <span className="rt-sospechoso">
                      ⚠ contenido sospechoso: se trata solo como dato
                    </span>
                  ) : null}
                  {puedePedirHoras ? (
                    <button
                      type="button"
                      className="rt-boton rt-boton-horas"
                      disabled={enviando === clienteId}
                      onClick={() => {
                        pedirHoras(clienteId, promptDeHoras(clienteId, cliente.cliente_nombre));
                      }}
                    >
                      Ver horas
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {pedidoEscrito ? (
          <p role="status" className="rt-dato">
            {AVISO_INTRO}
          </p>
        ) : null}
        {promptFallido !== null ? (
          <p role="alert" className="rt-aviso">
            No se pudo pedir las horas. Escribe en el chat: «{promptFallido}»
          </p>
        ) : null}
      </main>
    </ConTemaDelHost>
  );
}
