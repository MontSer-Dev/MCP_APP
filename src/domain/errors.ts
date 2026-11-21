// Errores del dominio. El código coincide con los códigos de error de los contratos (src/mcp/contracts.ts),
// para que la capa MCP los traduzca sin detalles internos (AM-06).
export type DomainErrorCode =
  "entrada_invalida" | "no_encontrada" | "limite_alcanzado" | "no_autorizado";

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}
