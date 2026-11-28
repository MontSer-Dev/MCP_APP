// Registro de usuarios (cierre de la Parte 13; D5 y D15). Un usuario existe para la aplicación cuando tiene una fila
// en `app.users`: sin ella no se le puede asociar a un equipo (clave foránea) ni mostrar su alias. Lo usa el
// comando de administración de equipos, fuera del chat (D15), nunca una herramienta MCP.
export type UserKind = "tecnico" | "responsable" | "sistema";

export interface RegisteredUser {
  // Alias fijo e irrepetible (TEC-0001…) de un técnico; los demás no lo llevan.
  readonly alias: string | null;
}

export interface UserRegistry {
  // Registra al usuario si no existe y lo devuelve. Un técnico recibe su alias la primera vez y lo conserva;
  // volver a registrarlo no cambia nada.
  ensure(tecnicoId: string, kind: UserKind): Promise<RegisteredUser>;
}
