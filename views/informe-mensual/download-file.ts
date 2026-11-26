// Descarga del archivo a través del host (H8, opción A). El estándar de MCP Apps (ext-apps 2.0.3) define la
// petición «ui/download-file» del View al host: App.downloadFile la envía. mcp-use 2.12.3 no ofrece ningún
// hook público para llegar a la instancia de App que gestiona (solo la usa por dentro), y crear una segunda App
// con ext-apps repetiría el saludo con el host. Por eso este módulo envía la misma petición JSON-RPC por
// postMessage al host (window.parent, el único destinatario posible de un iframe) y espera su respuesta, con
// el mismo contrato que App.downloadFile: devuelve el resultado del host ({ isError? }) y lanza si caduca.
// Si mcp-use publica algún día un hook para la App, basta con sustituir este módulo.
// El archivo (blob en base64) solo vive en el argumento de la llamada: este módulo no lo guarda.
export interface RecursoIncrustado {
  readonly type: "resource";
  readonly resource: {
    readonly uri: string;
    readonly mimeType: string;
    readonly blob: string;
  };
}

export interface PeticionDeDescarga {
  readonly contents: readonly RecursoIncrustado[];
}

export interface ResultadoDeDescarga {
  readonly isError?: boolean;
}

// El host muestra normalmente un diálogo de confirmación: se da tiempo a la persona para decidir.
export const ESPERA_MAXIMA_MS = 120_000;

let contador = 0;

function esRespuestaA(dato: unknown, id: string): dato is { result?: unknown; error?: unknown } {
  return typeof dato === "object" && dato !== null && "id" in dato && dato.id === id;
}

export function descargarArchivo(peticion: PeticionDeDescarga): Promise<ResultadoDeDescarga> {
  contador += 1;
  const id = `informe-descarga-${String(contador)}`;
  return new Promise<ResultadoDeDescarga>((resolver, rechazar) => {
    const limpiar = () => {
      window.removeEventListener("message", alRecibir);
      clearTimeout(temporizador);
    };
    const alRecibir = (evento: MessageEvent) => {
      if (evento.source !== window.parent || !esRespuestaA(evento.data, id)) return;
      limpiar();
      if (evento.data.error !== undefined) {
        rechazar(new Error("El host rechazó la petición de descarga."));
        return;
      }
      const resultado = evento.data.result;
      resolver(
        typeof resultado === "object" && resultado !== null && "isError" in resultado
          ? { isError: resultado.isError === true }
          : {},
      );
    };
    const temporizador = setTimeout(() => {
      limpiar();
      rechazar(new Error("El host no respondió a la petición de descarga."));
    }, ESPERA_MAXIMA_MS);
    window.addEventListener("message", alRecibir);
    window.parent.postMessage(
      { jsonrpc: "2.0", id, method: "ui/download-file", params: peticion },
      "*",
    );
  });
}
