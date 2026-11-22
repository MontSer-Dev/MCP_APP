// Widget «Lista de tareas» (Parte 4). Contenedor: conecta los hooks de mcp-use con el componente de
// presentación. El resultado inicial llega por useToolContext; cada cambio de filtro vuelve a llamar a
// listar_tareas (prueba 6) y se muestra el último resultado. Errores hacia fuera: mensajes genéricos.
// ThemeProvider aplica el tema claro u oscuro y los estilos del host (C8, S10); colorScheme hace que
// los controles nativos, como las listas desplegables, también sigan el tema.
import { ThemeProvider, useCallTool, useToolContext } from "mcp-use/react";
import { useEffect, useState, type ReactNode } from "react";
import "./styles.css";
import { DeleteDialog } from "./delete-dialog.tsx";
import { NewTaskForm, type NuevaTarea } from "./new-task-form.tsx";
import { TaskList } from "./task-list.tsx";
import type { CambiosDeTarea } from "./task-row.tsx";
import { errorCode, errorMessage } from "./tool-error-message.ts";
import type { Filtros, TareaPublica } from "./types.ts";

// Aviso tras un cambio, con «Deshacer» si se puede deshacer (boceto: 5 segundos).
const DURACION_AVISO_MS = 5000;

// Borrado pendiente de confirmar: la tarea y el permiso de un solo uso que emitió el servidor (paso 1).
interface BorradoPendiente {
  readonly tarea: TareaPublica;
  readonly confirmacion: string;
}

interface Aviso {
  readonly texto: string;
  readonly deshacer?: () => void;
}

// Los valores actuales de los campos que se van a cambiar: es lo que «Deshacer» vuelve a poner.
function valoresAnteriores(tarea: TareaPublica, cambios: CambiosDeTarea): CambiosDeTarea {
  return {
    ...(cambios.titulo === undefined ? {} : { titulo: tarea.titulo }),
    ...(cambios.prioridad === undefined ? {} : { prioridad: tarea.prioridad }),
    ...(cambios.fecha_limite === undefined ? {} : { fecha_limite: tarea.fecha_limite }),
  };
}

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

// Solo los filtros del contrato; cualquier otro dato de la entrada se ignora.
function filtrosDe(entrada: Filtros | undefined): Filtros {
  return {
    ...(entrada?.estado === undefined ? {} : { estado: entrada.estado }),
    ...(entrada?.prioridad === undefined ? {} : { prioridad: entrada.prioridad }),
  };
}

export default function ListaTareasView() {
  const contexto = useToolContext<"listar_tareas">();
  const actualizar = useCallTool("listar_tareas");
  const crear = useCallTool("crear_tarea");
  const completar = useCallTool("completar_tarea");
  const editar = useCallTool("editar_tarea");
  const borrar = useCallTool("borrar_tarea");
  const [elegidos, setElegidos] = useState<Filtros | undefined>(undefined);
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [errorAlCrear, setErrorAlCrear] = useState<string | undefined>(undefined);
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | undefined>(undefined);
  const [errorDeAccion, setErrorDeAccion] = useState<string | undefined>(undefined);
  const [borrado, setBorrado] = useState<BorradoPendiente | undefined>(undefined);

  useEffect(() => {
    if (aviso === undefined) return undefined;
    const temporizador = setTimeout(() => {
      setAviso(undefined);
    }, DURACION_AVISO_MS);
    return () => {
      clearTimeout(temporizador);
    };
  }, [aviso]);

  if (contexto.status === "pending") {
    return (
      <ConTemaDelHost>
        <p className="lt lt-vacio">Cargando tus tareas…</p>
      </ConTemaDelHost>
    );
  }
  if (contexto.status === "error") {
    return (
      <ConTemaDelHost>
        <p className="lt lt-aviso">No se pudieron cargar las tareas.</p>
      </ConTemaDelHost>
    );
  }

  const filtros = elegidos ?? filtrosDe(contexto.toolInput);
  const datos = actualizar.data?.structuredContent ?? contexto.toolOutput;

  const cambiarFiltros = (nuevos: Filtros) => {
    const anteriores = filtros;
    setElegidos(nuevos);
    // Si falla, el aviso sale de actualizar.error y los filtros vuelven a los de la lista que se ve
    // (aviso R3-filter-result-desync), para poder reintentar. El orden de las respuestas lo resuelve
    // useCallTool: solo la última llamada actualiza su estado.
    actualizar.callTool(nuevos).catch(() => {
      setElegidos(anteriores);
    });
  };

  // Tras una escritura, la lista se vuelve a pedir con los filtros que se ven (el fallo, en actualizar.error).
  const refrescar = () => {
    actualizar.callTool(filtros).catch(() => undefined);
  };

  const crearTarea = (datos: NuevaTarea) => {
    setCreando(true);
    setErrorAlCrear(undefined);
    crear
      .callTool(datos)
      .then(() => {
        setFormularioAbierto(false);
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

  // Una escritura desde una fila: si va bien, se refresca la lista y se avisa; si falla, se dice por qué.
  const accion = (promesa: Promise<unknown>, generico: string, alTerminar: () => void) => {
    setErrorDeAccion(undefined);
    promesa
      .then(() => {
        refrescar();
        alTerminar();
      })
      .catch((error: unknown) => {
        setAviso(undefined);
        setErrorDeAccion(errorMessage(error, generico));
      });
  };

  const deshecho = () => {
    setAviso({ texto: "Cambio deshecho." });
  };

  const completarTarea = (tarea: TareaPublica, estado: TareaPublica["estado"]) => {
    const generico = "No se pudo cambiar la tarea. Inténtalo de nuevo.";
    accion(completar.callTool({ id: tarea.id, estado }), generico, () => {
      setAviso({
        texto: estado === "completada" ? "Tarea completada." : "Tarea marcada como pendiente.",
        deshacer: () => {
          accion(completar.callTool({ id: tarea.id, estado: tarea.estado }), generico, deshecho);
        },
      });
    });
  };

  const editarTarea = (tarea: TareaPublica, cambios: CambiosDeTarea) => {
    const generico = "No se pudieron guardar los cambios. Inténtalo de nuevo.";
    const anteriores = valoresAnteriores(tarea, cambios);
    accion(editar.callTool({ id: tarea.id, ...cambios }), generico, () => {
      setAviso({
        texto: "Cambios guardados.",
        deshacer: () => {
          accion(editar.callTool({ id: tarea.id, ...anteriores }), generico, deshecho);
        },
      });
    });
  };

  // Borrado en dos pasos (boceto; V4.3). Paso 1: borrar_tarea sin permiso no borra y devuelve el permiso.
  const pedirBorrado = (tarea: TareaPublica) => {
    setErrorDeAccion(undefined);
    setAviso(undefined);
    borrar
      .callTool({ id: tarea.id })
      .then((resultado) => {
        const salida = resultado.structuredContent;
        if (salida.resultado === "confirmacion_requerida") {
          setBorrado({ tarea, confirmacion: salida.confirmacion });
        }
      })
      .catch((error: unknown) => {
        setErrorDeAccion(errorMessage(error, "No se pudo borrar la tarea. Inténtalo de nuevo."));
      });
  };

  // Paso 2: solo «Borrar tarea» llama con el permiso. Si caducó, el boceto pide decirlo así.
  const confirmarBorrado = () => {
    if (borrado === undefined) return;
    const { tarea, confirmacion } = borrado;
    setBorrado(undefined);
    borrar
      .callTool({ id: tarea.id, confirmacion })
      .then(() => {
        refrescar();
        setAviso({ texto: "Tarea borrada." });
      })
      .catch((error: unknown) => {
        setErrorDeAccion(
          errorCode(error) === "confirmacion_requerida"
            ? "Ha pasado demasiado tiempo. Vuelve a intentarlo."
            : errorMessage(error, "No se pudo borrar la tarea. Inténtalo de nuevo."),
        );
      });
  };

  const nuevaTarea = formularioAbierto ? (
    <NewTaskForm
      onSubmit={crearTarea}
      onCancel={() => {
        setFormularioAbierto(false);
        setErrorAlCrear(undefined);
      }}
      error={errorAlCrear}
      enviando={creando}
    />
  ) : (
    <button
      type="button"
      className="lt-boton"
      onClick={() => {
        setFormularioAbierto(true);
      }}
    >
      + Nueva tarea
    </button>
  );

  return (
    <ConTemaDelHost>
      <main>
        <TaskList
          debajoDeCabecera={nuevaTarea}
          onCompletar={completarTarea}
          onEditar={editarTarea}
          onBorrar={pedirBorrado}
          tareas={datos.tareas}
          total={datos.total}
          filtros={filtros}
          onFiltrosChange={cambiarFiltros}
        />
        {borrado === undefined ? null : (
          <DeleteDialog
            titulo={borrado.tarea.titulo}
            onConfirmar={confirmarBorrado}
            onCancelar={() => {
              setBorrado(undefined);
            }}
          />
        )}
        {aviso === undefined ? null : (
          <div role="status" className="lt-aviso-cambio">
            {aviso.texto}
            {aviso.deshacer === undefined ? null : (
              <button
                type="button"
                onClick={() => {
                  const deshacer = aviso.deshacer;
                  setAviso(undefined);
                  deshacer?.();
                }}
              >
                Deshacer
              </button>
            )}
          </div>
        )}
        {errorDeAccion === undefined ? null : (
          <p role="alert" className="lt-aviso">
            {errorDeAccion}
          </p>
        )}
        {actualizar.error === undefined ? null : (
          <p role="alert" className="lt-aviso">
            No se pudo actualizar la lista. Inténtalo de nuevo.
          </p>
        )}
      </main>
    </ConTemaDelHost>
  );
}
