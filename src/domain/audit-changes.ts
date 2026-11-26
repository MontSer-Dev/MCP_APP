// Puerto de la auditoría de cambios (Parte 10, S4; migración 006, tabla app.audit_changes). Cada entrada dice
// quién (identificador interno, nunca un nombre), qué acción, sobre qué recurso, el valor anterior y el nuevo,
// y el motivo cuando la acción lo exige (Dirección consulta el detalle por técnico, D2). Nunca guarda tokens
// ni el `subject`. Es de solo inserción. Adaptadores: en memoria y Postgres.
// Parte 11 (S4): los catálogos añaden crear, editar, desactivar y reactivar; «borrar» vale también para los
// presupuestos. La migración que amplía los CHECK de app.audit_changes debe admitir exactamente estos valores.
export type ChangeAction =
  | "corregir"
  | "borrar"
  | "cerrar_mes"
  | "reabrir_mes"
  | "consultar_detalle"
  | "cambiar_asociacion"
  | "crear"
  | "editar"
  | "desactivar"
  | "reactivar";

export type ChangeResourceType =
  | "tarea"
  | "periodo"
  | "asociacion"
  | "consulta"
  | "cliente"
  | "subcliente"
  | "proyecto"
  | "bloque"
  | "presupuesto"
  | "sesion"; // Parte 12 (migración 010): sesiones de trabajo (cronómetros).

// Valores anterior y nuevo: objetos planos con solo los campos que cambian.
export type ChangeValues = Readonly<Record<string, string | number | boolean | null>>;

export interface ChangeEvent {
  readonly occurredAt: Date;
  readonly actor: string;
  readonly action: ChangeAction;
  readonly resourceType: ChangeResourceType;
  // Identificador del recurso (id de tarea, mes `AAAA-MM-01`, id de asociación); como mucho 64 caracteres.
  readonly resource: string | null;
  readonly before: ChangeValues | null;
  readonly after: ChangeValues | null;
  // Obligatorio (1 a 500 caracteres) si la acción es `consultar_detalle`; si no, null.
  readonly reason: string | null;
  readonly correlation: string | null;
}

export interface AuditChangeLog {
  record(event: ChangeEvent): Promise<void>;
}
