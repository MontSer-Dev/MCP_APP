// Widget «Mi trabajo» (Parte 12, D13). Contenedor: conecta los hooks de mcp-use con los componentes de
// presentación. El resultado inicial llega por useToolContext; tras cada Empezar o Parar se vuelve a pedir
// mi_trabajo y se muestra el último resultado (la hora válida es siempre la del servidor). Empezar y Parar no
// piden confirmación (D7). Errores hacia fuera: mensajes genéricos.
import { ThemeProvider, useCallTool, useToolContext } from "mcp-use/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NewTaskForm, type NuevaTarea } from "./new-task-form.tsx";
import { OpenTasks } from "./open-tasks.tsx";
import { RunningTimers } from "./running-timers.tsx";
import "./styles.css";
import { formatoHoras } from "./elapsed.ts";
import { errorMessage } from "./tool-error-message.ts";
import type { MiTrabajoCronometro, MiTrabajoTarea } from "./types.ts";

// Máximo de tareas en marcha a la vez (S2, D7).
const MAX_EN_MARCHA = 2;
// El tiempo transcurrido se repinta cada segundo con el reloj del navegador (orientativo).
const REFRESCO_MS = 1000;

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

export default function MiTrabajoView() {
  const contexto = useToolContext<"mi_trabajo">();
  const actualizar = useCallTool("mi_trabajo");
  const iniciar = useCallTool("iniciar_tarea");
  const parar = useCallTool("parar_tarea");
  const completar = useCallTool("completar_tarea");
  const crear = useCallTool("crear_tarea");
  const clientes = useCallTool("buscar_clientes");
  const presupuestos = useCallTool("listar_presupuestos");
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [errorAlCrear, setErrorAlCrear] = useState<string | undefined>(undefined);
  const [creando, setCreando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [errorDeAccion, setErrorDeAccion] = useState<string | undefined>(undefined);
  // Tareas con una escritura en curso: sus botones se desactivan para no enviar dos veces la misma orden. La
  // referencia evita la carrera entre dos clics seguidos.
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(new Set());
  const enCurso = useRef(new Set<string>());

  useEffect(() => {
    const temporizador = setInterval(() => {
      setAhora(Date.now());
    }, REFRESCO_MS);
    return () => {
      clearInterval(temporizador);
    };
  }, []);

  if (contexto.status === "pending") {
    return (
      <ConTemaDelHost>
        <p className="mt mt-vacio">Cargando tu trabajo…</p>
      </ConTemaDelHost>
    );
  }
  if (contexto.status === "error") {
    return (
      <ConTemaDelHost>
        <p className="mt mt-aviso">No se pudo cargar tu trabajo.</p>
      </ConTemaDelHost>
    );
  }

  const datos = actualizar.data?.structuredContent ?? contexto.toolOutput;
  const enMarcha = new Set(datos.cronometros.map((cronometro) => cronometro.tarea_id));
  const dosEnMarcha = datos.cronometros.length >= MAX_EN_MARCHA;

  const marcarOcupada = (id: string, ocupada: boolean) => {
    if (ocupada) enCurso.current.add(id);
    else enCurso.current.delete(id);
    setOcupadas(new Set(enCurso.current));
  };

  // Una escritura acotada: si va bien se vuelve a pedir mi_trabajo; si falla, se dice por qué.
  const ejecutar = (id: string, promesa: Promise<unknown>, generico: string) => {
    if (enCurso.current.has(id)) return;
    setErrorDeAccion(undefined);
    marcarOcupada(id, true);
    promesa
      .then(() => actualizar.callTool({}))
      .catch((error: unknown) => {
        setErrorDeAccion(errorMessage(error, generico));
      })
      .finally(() => {
        marcarOcupada(id, false);
      });
  };

  const empezar = (tarea: MiTrabajoTarea) => {
    if (dosEnMarcha) return;
    ejecutar(
      tarea.id,
      iniciar.callTool({ tarea_id: tarea.id }),
      "No se pudo empezar la tarea. Inténtalo de nuevo.",
    );
  };

  // Completar: solo una tarea ya empezada (el servidor lo exige también y responde con su propio mensaje).
  const completarTarea = (tarea: MiTrabajoTarea) => {
    if (!tarea.empezada) return;
    ejecutar(
      tarea.id,
      completar.callTool({ id: tarea.id, estado: "completada" }),
      "No se pudo completar la tarea. Inténtalo de nuevo.",
    );
  };

  const pararCronometro = (cronometro: MiTrabajoCronometro) => {
    ejecutar(
      cronometro.tarea_id,
      parar.callTool({ tarea_id: cronometro.tarea_id }),
      "No se pudo parar la tarea. Inténtalo de nuevo.",
    );
  };

  const refrescar = () => {
    actualizar.callTool({}).catch(() => undefined);
  };

  const cerrarFormulario = () => {
    setFormularioAbierto(false);
    setErrorAlCrear(undefined);
  };

  // Crear (y empezar): primero crear_tarea; con «Crear y empezar», iniciar_tarea sobre la tarea que devolvió el
  // servidor. Si la tarea se crea pero no empieza, el formulario se cierra (la tarea existe) y se avisa.
  const crearTarea = (datosNuevos: NuevaTarea, empezar: boolean) => {
    setCreando(true);
    setErrorAlCrear(undefined);
    setErrorDeAccion(undefined);
    crear
      .callTool(datosNuevos)
      .then(async (resultado) => {
        cerrarFormulario();
        if (empezar) {
          try {
            await iniciar.callTool({ tarea_id: resultado.structuredContent.tarea.id });
          } catch {
            setErrorDeAccion(
              "La tarea se creó, pero no se pudo empezar. Pulsa Empezar en la lista.",
            );
          }
        }
        refrescar();
      })
      .catch((error: unknown) => {
        setErrorAlCrear(
          errorMessage(error, "No se pudo crear la tarea. Revisa los datos e inténtalo de nuevo."),
        );
      })
      .finally(() => {
        setCreando(false);
      });
  };

  const buscarClientes = async (consulta: string) => {
    const resultado = (await clientes.callTool({ consulta })).structuredContent;
    if (resultado.status === "ninguna") return [];
    if (resultado.status === "una") return [resultado.cliente];
    return resultado.clientes;
  };

  const presupuestosDelCliente = async (clienteId: string) => {
    const resultado = await presupuestos.callTool({ cliente_id: clienteId });
    return resultado.structuredContent.presupuestos.filter((presupuesto) => presupuesto.activo);
  };

  const nuevaTarea = formularioAbierto ? (
    <NewTaskForm
      onSubmit={crearTarea}
      onCancel={cerrarFormulario}
      buscarClientes={buscarClientes}
      listarPresupuestos={presupuestosDelCliente}
      error={errorAlCrear}
      enviando={creando}
      permitirEmpezar
      dosEnMarcha={dosEnMarcha}
    />
  ) : (
    <button
      type="button"
      className="mt-boton mt-boton-nueva"
      onClick={() => {
        setFormularioAbierto(true);
      }}
    >
      Nueva tarea
    </button>
  );

  return (
    <ConTemaDelHost>
      <main className="mt">
        <header className="mt-cabecera">
          <h2>Mi trabajo</h2>
          <p className="mt-total">Hoy: {formatoHoras(datos.total_imputado_hoy)}</p>
        </header>
        <RunningTimers
          cronometros={datos.cronometros}
          ahora={ahora}
          onParar={pararCronometro}
          ocupadas={ocupadas}
        />
        <OpenTasks
          tareas={datos.tareas}
          total={datos.tareas_total}
          enMarcha={enMarcha}
          dosEnMarcha={dosEnMarcha}
          onEmpezar={empezar}
          onCompletar={completarTarea}
          ocupadas={ocupadas}
        />
        {nuevaTarea}
        {errorDeAccion === undefined ? null : (
          <p role="alert" className="mt-aviso">
            {errorDeAccion}
          </p>
        )}
        {actualizar.error === undefined ? null : (
          <p role="alert" className="mt-aviso">
            No se pudo actualizar tu trabajo. Inténtalo de nuevo.
          </p>
        )}
      </main>
    </ConTemaDelHost>
  );
}
