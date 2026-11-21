// Política de autorización de las Etapas 1 a 3 (CLAUDE.md): «cada usuario solo accede a sus propias
// tareas». Deniega por defecto: solo permite las acciones que conoce y siempre limitadas al propio sujeto.
// La identidad (el sujeto) sale del contexto autenticado del servidor, nunca de argumentos (AM-02).
import { type TaskAction, type TaskAuthorizer } from "../domain/authorization.ts";

const KNOWN_ACTIONS: ReadonlySet<TaskAction> = new Set([
  "listar",
  "leer",
  "crear",
  "editar",
  "completar",
  "borrar",
]);

export const ownerOnlyPolicy: TaskAuthorizer = {
  authorize(subject, action) {
    if (subject === "" || !KNOWN_ACTIONS.has(action)) return { allowed: false };
    return { allowed: true, ownerId: subject };
  },
};
