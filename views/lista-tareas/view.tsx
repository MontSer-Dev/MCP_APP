// Widget «Lista de tareas» (Parte 4). Contenedor: conecta los hooks de mcp-use con el componente de
// presentación. El resultado inicial llega por useToolContext; cada cambio de filtro vuelve a llamar a
// listar_tareas (prueba 6) y se muestra el último resultado. Errores hacia fuera: mensajes genéricos.
// ThemeProvider aplica el tema claro u oscuro y los estilos del host (C8, S10); colorScheme hace que
// los controles nativos, como las listas desplegables, también sigan el tema.
import { ThemeProvider, useCallTool, useToolContext } from "mcp-use/react";
import { useState, type ReactNode } from "react";
import "./styles.css";
import { TaskList } from "./task-list.tsx";
import type { Filtros } from "./types.ts";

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
  const [elegidos, setElegidos] = useState<Filtros | undefined>(undefined);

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

  return (
    <ConTemaDelHost>
      <main>
        <TaskList
          tareas={datos.tareas}
          total={datos.total}
          filtros={filtros}
          onFiltrosChange={cambiarFiltros}
        />
        {actualizar.error === undefined ? null : (
          <p role="alert" className="lt-aviso">
            No se pudo actualizar la lista. Inténtalo de nuevo.
          </p>
        )}
      </main>
    </ConTemaDelHost>
  );
}
