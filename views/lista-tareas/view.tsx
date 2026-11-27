// Widget «Lista de tareas» (Parte 4). Contenedor: conecta los hooks de mcp-use con el componente de
// presentación. El resultado inicial llega por useToolContext; cada cambio de filtro vuelve a llamar a
// listar_tareas (prueba 6) y se muestra el último resultado. Errores hacia fuera: mensajes genéricos.
// ThemeProvider aplica el tema claro u oscuro y los estilos del host (C8, S10); colorScheme hace que
// los controles nativos, como las listas desplegables, también sigan el tema.
import { ThemeProvider, useCallTool, useModelContext, useToolContext } from "mcp-use/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AVISO_DE_DATOS, asData } from "./model-text.ts";
import "./styles.css";
import { DeleteDialog } from "./delete-dialog.tsx";
import { NewTaskForm, type NuevaTarea } from "./new-task-form.tsx";
import { TaskList } from "./task-list.tsx";
import type { CambiosDeTarea } from "./task-row.tsx";
import { errorCode, errorMessage } from "./tool-error-message.ts";
import type { Filtros, TareaPublica } from "./types.ts";

// Aviso al modelo tras un cambio hecho en la App (Parte 5, prueba 6). useModelContext lo deja en el contexto del
// modelo sin escribir en el chat (useSendFollowUp hablaría en nombre de la persona). Una sola clave: el modelo
// solo ve el último cambio. Mínimo (AM-21): qué hizo la persona y el título como dato, sin id, descripción ni
// fechas.
const CLAVE_DE_CAMBIO = "ultimo-cambio";

// «accion» es todo lo que va antes de «la tarea»: «ha creado en la App», «ha deshecho en la App el último
// cambio de»…
function resumenDeCambio(accion: string, titulo: string): string {
  return `La persona ${accion} la tarea ${asData(titulo)}.\n${AVISO_DE_DATOS}`;
}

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
  const clientes = useCallTool("buscar_clientes");
  const presupuestos = useCallTool("listar_presupuestos");
  const completar = useCallTool("completar_tarea");
  const editar = useCallTool("editar_tarea");
  const borrar = useCallTool("borrar_tarea");
  const modelo = useModelContext();
  const [elegidos, setElegidos] = useState<Filtros | undefined>(undefined);
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [errorAlCrear, setErrorAlCrear] = useState<string | undefined>(undefined);
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | undefined>(undefined);
  const [errorDeAccion, setErrorDeAccion] = useState<string | undefined>(undefined);
  const [borrado, setBorrado] = useState<BorradoPendiente | undefined>(undefined);
  // Tareas con una escritura en curso: sus controles se desactivan para no enviar dos veces el mismo cambio
  // (aviso R3-checkbox-no-inflight-guard). La referencia evita la carrera entre dos clics seguidos.
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(new Set());
  const enCurso = useRef(new Set<string>());
  // Cada envío del formulario tiene su número; al cancelar se adelanta, y la respuesta tardía del envío
  // cancelado se descarta (aviso R3-stale-create-error-after-cancel).
  const envioDeCreacion = useRef(0);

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

  // Si no llega al modelo, no se molesta a la persona: el cambio ya está hecho y se ve en la lista.
  const informarAlModelo = (frase: string, titulo: string) => {
    modelo
      .add(CLAVE_DE_CAMBIO, { type: "text", text: resumenDeCambio(frase, titulo) })
      .catch(() => undefined);
  };

  // Tras una escritura, la lista se vuelve a pedir con los filtros que se ven (el fallo, en actualizar.error).
  const refrescar = () => {
    actualizar.callTool(filtros).catch(() => undefined);
  };

  // Catálogo para el formulario único: cliente buscable y presupuestos de ese cliente (solo los activos).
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

  const crearTarea = (datos: NuevaTarea) => {
    const envio = ++envioDeCreacion.current;
    const vigente = () => envio === envioDeCreacion.current;
    setCreando(true);
    setErrorAlCrear(undefined);
    crear
      .callTool(datos)
      .then((resultado) => {
        // La tarea existe aunque se cancelara: se refresca y se avisa; el formulario solo se cierra si sigue
        // siendo el de este envío.
        if (vigente()) setFormularioAbierto(false);
        refrescar();
        informarAlModelo("ha creado en la App", resultado.structuredContent.tarea.titulo);
      })
      .catch((error: unknown) => {
        if (!vigente()) return;
        setErrorAlCrear(
          errorMessage(error, "No se pudo crear la tarea. Revisa los datos e inténtalo de nuevo."),
        );
      })
      .finally(() => {
        if (vigente()) setCreando(false);
      });
  };

  const marcarOcupada = (id: string, ocupada: boolean) => {
    if (ocupada) enCurso.current.add(id);
    else enCurso.current.delete(id);
    setOcupadas(new Set(enCurso.current));
  };

  // Una escritura desde una fila: si va bien, se refresca la lista y se avisa; si falla, se dice por qué.
  // Devuelve si fue bien; mientras dura, la tarea queda ocupada.
  const ejecutarCambio = (
    id: string,
    promesa: Promise<unknown>,
    generico: string,
    alTerminar: () => void,
  ): Promise<boolean> => {
    setErrorDeAccion(undefined);
    marcarOcupada(id, true);
    return promesa
      .then(() => {
        refrescar();
        alTerminar();
        return true;
      })
      .catch((error: unknown) => {
        setAviso(undefined);
        setErrorDeAccion(errorMessage(error, generico));
        return false;
      })
      .finally(() => {
        marcarOcupada(id, false);
      });
  };

  // Deshacer también es un cambio: se avisa al modelo, o creería que la tarea sigue como antes de deshacer.
  const deshecho = (titulo: string) => () => {
    informarAlModelo("ha deshecho en la App el último cambio de", titulo);
    setAviso({ texto: "Cambio deshecho." });
  };

  const completarTarea = (tarea: TareaPublica, estado: TareaPublica["estado"]) => {
    if (enCurso.current.has(tarea.id)) return;
    const generico = "No se pudo cambiar la tarea. Inténtalo de nuevo.";
    void ejecutarCambio(tarea.id, completar.callTool({ id: tarea.id, estado }), generico, () => {
      informarAlModelo(
        estado === "completada"
          ? "ha marcado como completada en la App"
          : "ha devuelto a pendiente en la App",
        tarea.titulo,
      );
      setAviso({
        texto: estado === "completada" ? "Tarea completada." : "Tarea marcada como pendiente.",
        deshacer: () => {
          void ejecutarCambio(
            tarea.id,
            completar.callTool({ id: tarea.id, estado: tarea.estado }),
            generico,
            deshecho(tarea.titulo),
          );
        },
      });
    });
  };

  // Devuelve una promesa que se rechaza si no se guardó: la fila deja la edición abierta con lo escrito
  // (aviso R3-edit-lost-on-failure).
  const editarTarea = (tarea: TareaPublica, cambios: CambiosDeTarea): Promise<void> => {
    const generico = "No se pudieron guardar los cambios. Inténtalo de nuevo.";
    const anteriores = valoresAnteriores(tarea, cambios);
    return ejecutarCambio(tarea.id, editar.callTool({ id: tarea.id, ...cambios }), generico, () => {
      informarAlModelo("ha editado en la App", cambios.titulo ?? tarea.titulo);
      setAviso({
        texto: "Cambios guardados.",
        deshacer: () => {
          void ejecutarCambio(
            tarea.id,
            editar.callTool({ id: tarea.id, ...anteriores }),
            generico,
            deshecho(tarea.titulo),
          );
        },
      });
    }).then((guardado) => {
      if (!guardado) throw new Error("No se guardaron los cambios.");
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
        informarAlModelo("ha borrado en la App", tarea.titulo);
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
        envioDeCreacion.current += 1;
        setFormularioAbierto(false);
        setErrorAlCrear(undefined);
        setCreando(false);
      }}
      buscarClientes={buscarClientes}
      listarPresupuestos={presupuestosDelCliente}
      error={errorAlCrear}
      enviando={creando}
      permitirEmpezar={false}
      dosEnMarcha={false}
    />
  ) : (
    <button
      type="button"
      className="lt-boton lt-boton-nueva"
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
          ocupadas={ocupadas}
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
