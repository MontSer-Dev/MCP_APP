// Scopes de cada herramienta (Parte 7, C4; S3.4, S4; decisión D-3). mcp-use comprueba en cada tools/call
// que el token lleve el scope declarado y, si no, responde «insufficient_scope» sin llamar a la
// herramienta. El scope es un permiso del token, no de negocio: la función de autorización sigue
// decidiendo sobre cada tarea.
import type { MCPServer } from "mcp-use";
import type { CallerIdentity } from "../auth/caller-identity.ts";

export const SCOPE_READ = "tareas:leer";
export const SCOPE_WRITE = "tareas:escribir";

/** Servidor con OAuth: las herramientas reciben la identidad verificada en `ctx.auth.user`. */
export type TaskServer = MCPServer<CallerIdentity>;
