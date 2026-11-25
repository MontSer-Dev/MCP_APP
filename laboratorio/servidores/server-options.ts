// Opciones comunes de los servidores del laboratorio (Parte 9, C1). Se declaran explícitas aunque coincidan
// con el valor por defecto (CLAUDE.md).
export const LAB_SERVER_SECURITY = {
  // El registro de peticiones de mcp-use escribe en la salida estándar, que en stdio es el canal del
  // protocolo: con él activo, el host recibiría líneas que no son JSON-RPC.
  logging: { enabled: false },
  // Los hosts actuales hablan versiones anteriores a 2026-07-28: se atienden sin sesión, como en la Parte 1.
  legacy: "stateless",
} as const;

export function text(value: string) {
  return { content: [{ type: "text" as const, text: value }] };
}
