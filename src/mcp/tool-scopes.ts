// Scopes de cada herramienta (Parte 7, C4; S3.4, S4; decisión D-3). mcp-use comprueba en cada tools/call
// que el token lleve el scope declarado y, si no, responde «insufficient_scope» sin llamar a la
// herramienta. El scope es un permiso del token, no de negocio: la función de autorización sigue
// decidiendo sobre cada tarea.
import type { MCPServer } from "mcp-use";
import type { AuthenticatedCaller } from "../auth/caller-identity.ts";
import type { IdentityResolver } from "../auth/identity-resolver.ts";
import type { TaskActor } from "../domain/task-service.ts";

export const SCOPE_READ = "tareas:leer";
export const SCOPE_WRITE = "tareas:escribir";

/** Servidor con OAuth: las herramientas reciben la identidad y el rol verificados en `ctx.auth.user`. */
export type TaskServer = MCPServer<AuthenticatedCaller>;

/** Lo que una herramienta sabe de quien llama: la identidad y el rol verificados del token, si los hay. */
export interface ToolAuthContext {
  readonly auth?: { readonly user: AuthenticatedCaller };
}

/**
 * Quien llama, resuelto desde el contexto autenticado del servidor (Parte 7, C5; Parte 10, S8.6): el
 * identificador interno y el rol. Nunca desde los argumentos de una herramienta ni desde la interfaz.
 * Sin identidad, falla.
 */
export type CurrentActor = (ctx: ToolAuthContext) => Promise<TaskActor>;

/** Construye `currentActor`: el id sale de `identities.resolve` y el rol, de `ctx.auth.user.role`. */
export function createCurrentActor(identities: IdentityResolver): CurrentActor {
  return async (ctx) => {
    if (ctx.auth === undefined) throw new Error("Unauthenticated tool call");
    const { role, ...identity } = ctx.auth.user;
    return { id: await identities.resolve(identity), role };
  };
}
