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

// Parte 10 (ADR-005): cuatro roles, acciones por rol y propietario del dato. La política que decide vive en
// src/security/authorization.ts; aquí solo se define la pregunta y la respuesta.
export const ROLES = ["tecnico", "responsable", "administracion", "direccion"] as const;
export type Role = (typeof ROLES)[number];

export type Action =
  | "ver"
  | "ver_detalle"
  | "informe"
  | "resumen_tareas"
  | "crear"
  | "corregir"
  | "borrar"
  | "cronometro"
  | "catalogo"
  | "presupuesto_ver"
  | "presupuesto_gestionar"
  | "cerrar_mes"
  | "reabrir_mes"
  | "gestionar_usuarios";

// De quién es el dato respecto al solicitante: suyo, de un técnico de su equipo o ajeno.
export type Relation = "propio" | "equipo" | "ajeno";

// Ámbito que fija la decisión. El repositorio filtra siempre por él, desde la consulta (conjunto visible).
export type Scope =
  "propio" | "equipo" | "todos" | "resumen" | "detalle_con_motivo" | "sin_propietario";

export interface AccessRequest {
  // `null` es un token sin rol (o con más de uno): no es un rol conocido y se deniega (S8.2).
  readonly role: Role | null;
  readonly action: Action;
  readonly relation: Relation;
  // Las acciones de escritura exigen saber que el mes está abierto; si no se indica, se deniega.
  readonly monthOpen?: boolean;
  // Motivo declarado por Dirección para ver el detalle por técnico (D2).
  readonly reason?: string;
}

export type AccessDecision =
  { readonly allowed: true; readonly scope: Scope } | { readonly allowed: false };

// La función de autorización que se inyecta en los servicios del dominio (el dominio no importa src/security/).
export type Authorize = (request: AccessRequest) => AccessDecision;
