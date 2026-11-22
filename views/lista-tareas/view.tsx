// Widget «Lista de tareas» (Parte 4). Contenedor: conecta los hooks de mcp-use con el componente de
// presentación. El resultado inicial llega por useToolContext; cada cambio de filtro vuelve a llamar a
// listar_tareas (prueba 6) y se muestra el último resultado. Errores hacia fuera: mensajes genéricos.
import { useCallTool, useToolContext } from "mcp-use/react";
import { useState } from "react";
import { TaskList } from "./task-list.tsx";
import type { Filtros } from "./types.ts";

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

  if (contexto.status === "pending") return <p>Cargando tus tareas…</p>;
  if (contexto.status === "error") return <p>No se pudieron cargar las tareas.</p>;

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
    <main>
      <TaskList
        tareas={datos.tareas}
        total={datos.total}
        filtros={filtros}
        onFiltrosChange={cambiarFiltros}
      />
      {actualizar.error === undefined ? null : (
        <p role="alert">No se pudo actualizar la lista. Inténtalo de nuevo.</p>
      )}
    </main>
  );
}
