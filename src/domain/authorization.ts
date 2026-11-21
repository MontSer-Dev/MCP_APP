// Puerto de autorización del dominio (Parte 3, POL-001; docs/arquitectura.md, «Función de autorización
// centralizada»). El dominio define qué pregunta y la capa de seguridad decide (src/security/). Así el
// dominio no depende de ninguna política concreta y la Etapa 4 cambia la política sin tocar el dominio.
export type TaskAction = "listar" | "leer" | "crear" | "editar" | "completar" | "borrar";

// Si se permite, la decisión fija el ámbito: el propietario sobre el que puede actuar el sujeto. El
// repositorio busca siempre dentro de ese ámbito, así que una tarea ajena nunca se carga.
export type AuthorizationDecision =
  { readonly allowed: true; readonly ownerId: string } | { readonly allowed: false };

export interface TaskAuthorizer {
  authorize(subject: string, action: TaskAction): AuthorizationDecision;
}
