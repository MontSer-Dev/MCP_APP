// Cuerpo de error HTTP con la misma forma JSON-RPC que los rechazos propios de mcp-use (Parte 6), para
// que los clientes MCP vean un único tipo de rechazo. El mensaje es genérico: sin detalle interno.
export interface JsonRpcErrorBody {
  readonly jsonrpc: "2.0";
  readonly id: null;
  readonly error: { readonly code: -32000; readonly message: string };
}

export function jsonRpcErrorBody(message: string): JsonRpcErrorBody {
  return { jsonrpc: "2.0", id: null, error: { code: -32000, message } };
}
