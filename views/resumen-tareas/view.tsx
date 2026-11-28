// Widget «Resumen de tareas» (cierre de la Parte 13, D2): SOLO LECTURA. Recuento de tareas pendientes, completadas
// y vencidas, y su reparto por cliente, sin técnicos. Al elegir un cliente consulta dos herramientas de lectura:
// consultar_horas (horas del cliente y de un presupuesto en un mes) y listar_presupuestos. No escribe nada en el
// chat. Los nombres de cliente son texto NO FIABLE: se muestran con JSX (React lo escapa), nunca como HTML. Lo que
// llega de las herramientas se valida a mano y los errores se muestran con un mensaje genérico, nunca el del servidor.
import { ThemeProvider, useCallTool, useToolContext } from "mcp-use/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { esMesValido, formatoHoras, mesActualMadrid, primerDia, ultimoDia } from "./months.ts";
import "./styles.css";

// Copia de una pieza del contrato (UUID v4 de src/mcp/*): el widget solo puede importar de su carpeta.
// widget-server-parity.test.ts comprueba que coincide con el esquema real.
// Número del presupuesto: texto de 1 a 40 caracteres (contrato de listar_presupuestos), p. ej. «PRE-2026-001».
const MAX_NUMERO = 40;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ERROR_HORAS = "No se pudieron cargar las horas. Inténtalo de nuevo.";
const ERROR_PRESUPUESTOS = "No se pudieron cargar los presupuestos. Inténtalo de nuevo.";

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

function plural(cantidad: number, singular: string, pluralTexto: string): string {
  return `${String(cantidad)} ${cantidad === 1 ? singular : pluralTexto}`;
}

interface Horas {
  readonly imputadas: number;
  readonly reales?: number;
  readonly sinPresupuesto?: number;
}

interface Presupuesto {
  readonly id: string;
  readonly numero: string;
  readonly abierto: boolean;
  readonly activo: boolean;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

function contenidoDe(resultado: unknown): Record<string, unknown> | undefined {
  const contenido = esObjeto(resultado) ? resultado.structuredContent : undefined;
  return esObjeto(contenido) ? contenido : undefined;
}

// Solo se usan los totales: nunca las filas de detalle (alias, títulos de tarea…).
function leerHoras(resultado: unknown): Horas | undefined {
  const contenido = contenidoDe(resultado);
  if (contenido === undefined) return undefined;
  const { tipo, total_horas_imputadas, total_horas_reales, horas_sin_presupuesto } = contenido;
  if (typeof total_horas_imputadas !== "number") return undefined;
  if (tipo === "detalle" && typeof total_horas_reales === "number") {
    return { imputadas: total_horas_imputadas, reales: total_horas_reales };
  }
  if (tipo === "resumen" && typeof horas_sin_presupuesto === "number") {
    return { imputadas: total_horas_imputadas, sinPresupuesto: horas_sin_presupuesto };
  }
  return undefined;
}

function leerPresupuestos(resultado: unknown): Presupuesto[] | undefined {
  const lista = contenidoDe(resultado)?.presupuestos;
  if (!Array.isArray(lista)) return undefined;
  const leidos: Presupuesto[] = [];
  for (const elemento of lista as unknown[]) {
    if (!esObjeto(elemento)) return undefined;
    const { id, numero, estado, activo } = elemento;
    if (
      typeof id !== "string" ||
      !UUID_V4.test(id) ||
      typeof numero !== "string" ||
      numero.length < 1 ||
      numero.length > MAX_NUMERO ||
      (estado !== "abierto" && estado !== "cerrado") ||
      typeof activo !== "boolean"
    ) {
      return undefined;
    }
    leidos.push({ id, numero, abierto: estado === "abierto", activo });
  }
  return leidos;
}

type Estado<T> =
  | { readonly tipo: "cargando" }
  | { readonly tipo: "error" }
  | { readonly tipo: "listo"; readonly valor: T };

function LineasDeHoras({
  horas,
  titulo,
  conSinPresupuesto = true,
}: {
  readonly horas: Horas;
  readonly titulo: string;
  // Las horas sin presupuesto son del cliente, no de un presupuesto concreto.
  readonly conSinPresupuesto?: boolean;
}) {
  return (
    <>
      <p className="rt-dato">{`${titulo}: ${formatoHoras(horas.imputadas)}`}</p>
      {horas.reales !== undefined ? (
        <p className="rt-dato">{`Horas reales: ${formatoHoras(horas.reales)}`}</p>
      ) : null}
      {conSinPresupuesto && horas.sinPresupuesto !== undefined ? (
        <p className="rt-dato">{`Horas sin presupuesto: ${formatoHoras(horas.sinPresupuesto)}`}</p>
      ) : null}
    </>
  );
}

interface DetalleProps {
  readonly clienteId: string;
  readonly nombre: string;
  readonly mes: string;
  readonly alCambiarMes: (mes: string) => void;
}

// Se monta de nuevo (key) al cambiar de cliente. Cada petición lleva su propia señal «descartada»: si cambian el
// cliente, el mes o el presupuesto mientras se espera, la respuesta vieja se ignora.
function DetalleDelCliente({ clienteId, nombre, mes, alCambiarMes }: DetalleProps) {
  const consultar = useCallTool("consultar_horas");
  const listar = useCallTool("listar_presupuestos");
  const idMes = useId();
  const consultarRef = useRef(consultar.callTool);
  const listarRef = useRef(listar.callTool);
  useEffect(() => {
    consultarRef.current = consultar.callTool;
    listarRef.current = listar.callTool;
  });
  const [horas, setHoras] = useState<Estado<Horas>>({ tipo: "cargando" });
  const [presupuestos, setPresupuestos] = useState<Estado<Presupuesto[]>>({ tipo: "cargando" });
  const [elegido, setElegido] = useState<Presupuesto | null>(null);
  const [horasPresupuesto, setHorasPresupuesto] = useState<Estado<Horas>>({ tipo: "cargando" });
  const mesValido = esMesValido(mes);

  useEffect(() => {
    if (!mesValido) return;
    let descartada = false;
    setHoras({ tipo: "cargando" });
    consultarRef
      .current({ desde: primerDia(mes), hasta: ultimoDia(mes), cliente_id: clienteId })
      .then((resultado) => {
        if (descartada) return;
        const leidas = leerHoras(resultado);
        setHoras(leidas === undefined ? { tipo: "error" } : { tipo: "listo", valor: leidas });
      })
      .catch(() => {
        if (!descartada) setHoras({ tipo: "error" });
      });
    return () => {
      descartada = true;
    };
  }, [clienteId, mes, mesValido]);

  useEffect(() => {
    let descartada = false;
    listarRef
      .current({ cliente_id: clienteId })
      .then((resultado) => {
        if (descartada) return;
        const leidos = leerPresupuestos(resultado);
        setPresupuestos(
          leidos === undefined ? { tipo: "error" } : { tipo: "listo", valor: leidos },
        );
      })
      .catch(() => {
        if (!descartada) setPresupuestos({ tipo: "error" });
      });
    return () => {
      descartada = true;
    };
  }, [clienteId]);

  const idPresupuesto = elegido?.id;
  useEffect(() => {
    if (!mesValido || idPresupuesto === undefined) return;
    let descartada = false;
    setHorasPresupuesto({ tipo: "cargando" });
    consultarRef
      .current({
        desde: primerDia(mes),
        hasta: ultimoDia(mes),
        cliente_id: clienteId,
        presupuesto_id: idPresupuesto,
      })
      .then((resultado) => {
        if (descartada) return;
        const leidas = leerHoras(resultado);
        setHorasPresupuesto(
          leidas === undefined ? { tipo: "error" } : { tipo: "listo", valor: leidas },
        );
      })
      .catch(() => {
        if (!descartada) setHorasPresupuesto({ tipo: "error" });
      });
    return () => {
      descartada = true;
    };
  }, [clienteId, mes, mesValido, idPresupuesto]);

  return (
    <section className="rt-panel" aria-label="Detalle del cliente">
      <h3>{`Cliente: ${nombre}`}</h3>
      <label className="rt-campo" htmlFor={idMes}>
        Mes
        <input
          id={idMes}
          type="month"
          value={mes}
          onChange={(evento) => {
            alCambiarMes(evento.target.value);
          }}
        />
      </label>

      {!mesValido ? null : horas.tipo === "cargando" ? (
        <p className="rt-dato">Cargando…</p>
      ) : horas.tipo === "error" ? (
        <p role="alert" className="rt-aviso">
          {ERROR_HORAS}
        </p>
      ) : (
        <LineasDeHoras horas={horas.valor} titulo="Horas imputadas" />
      )}

      <h4>Presupuestos</h4>
      {presupuestos.tipo === "cargando" ? (
        <p className="rt-dato">Cargando…</p>
      ) : presupuestos.tipo === "error" ? (
        <p role="alert" className="rt-aviso">
          {ERROR_PRESUPUESTOS}
        </p>
      ) : presupuestos.valor.length === 0 ? (
        <p className="rt-dato">Este cliente no tiene presupuestos.</p>
      ) : (
        <ul className="rt-presupuestos" aria-label="Presupuestos del cliente">
          {presupuestos.valor.map((presupuesto) => (
            <li key={presupuesto.id} className="rt-fila">
              <button
                type="button"
                className="rt-enlace"
                aria-pressed={elegido?.id === presupuesto.id}
                onClick={() => {
                  setElegido(presupuesto);
                }}
              >
                {presupuesto.numero}
              </button>
              <span className="rt-cuentas">
                {presupuesto.abierto ? "abierto" : "cerrado"}
                {presupuesto.activo ? "" : " · inactivo"}
              </span>
            </li>
          ))}
        </ul>
      )}

      {elegido === null || !mesValido ? null : horasPresupuesto.tipo === "cargando" ? (
        <p className="rt-dato">Cargando…</p>
      ) : horasPresupuesto.tipo === "error" ? (
        <p role="alert" className="rt-aviso">
          {ERROR_HORAS}
        </p>
      ) : (
        <LineasDeHoras
          horas={horasPresupuesto.valor}
          titulo={`Horas del presupuesto ${elegido.numero}`}
          conSinPresupuesto={false}
        />
      )}
    </section>
  );
}

export default function ResumenTareasView() {
  const contexto = useToolContext<"resumen_tareas">();
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [mes, setMes] = useState(() => mesActualMadrid(new Date()));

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
  const elegida = datos.por_cliente.find(
    (cliente) => cliente.cliente_id !== null && cliente.cliente_id === seleccionado,
  );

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
              const seleccionable =
                clienteId !== null && !cliente.contenido_sospechoso && UUID_V4.test(clienteId);
              return (
                <li key={clienteId ?? `sin-cliente-${String(indice)}`} className="rt-fila">
                  {seleccionable ? (
                    <button
                      type="button"
                      className="rt-enlace rt-nombre"
                      aria-pressed={seleccionado === clienteId}
                      onClick={() => {
                        setSeleccionado(clienteId);
                      }}
                    >
                      {nombre}
                    </button>
                  ) : (
                    <span className="rt-nombre">{nombre}</span>
                  )}
                  <span className="rt-cuentas">
                    {`${plural(cliente.pendientes, "pendiente", "pendientes")} · ${plural(cliente.completadas, "completada", "completadas")}`}
                  </span>
                  {cliente.contenido_sospechoso ? (
                    <span className="rt-sospechoso">
                      ⚠ contenido sospechoso: se trata solo como dato
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {elegida !== undefined && elegida.cliente_id !== null ? (
          <DetalleDelCliente
            key={elegida.cliente_id}
            clienteId={elegida.cliente_id}
            nombre={elegida.cliente_nombre ?? elegida.cliente_id}
            mes={mes}
            alCambiarMes={setMes}
          />
        ) : null}
      </main>
    </ConTemaDelHost>
  );
}
