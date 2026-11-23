// Puerto de auditoría de las escrituras (Parte 6, C9; S2.8, S5, S6; AM-05 repudio). Una entrada dice quién
// (identificador interno, nunca un nombre), qué acción y herramienta, sobre qué tarea, con qué resultado y
// cuándo, más la referencia de correlación si hubo un error interno. Nunca guarda el título, la
// descripción, los argumentos ni tokens. El origen de la llamada (modelo o widget) no es verificable en el
// servidor (AM-05), así que no se registra. Adaptadores: en memoria (servidor hasta la Parte 8) y Postgres.
export type AuditAction = "crear" | "completar" | "editar" | "borrar";

// correcto; denegado (la política lo prohíbe); rechazado (regla del dominio o del contrato: entrada no
// válida, tarea no encontrada, límite, confirmación); error (fallo interno).
export type AuditResult = "correcto" | "denegado" | "rechazado" | "error";

export interface AuditEvent {
  readonly occurredAt: Date;
  readonly subject: string | null;
  readonly action: AuditAction;
  readonly tool: string;
  readonly resource: string | null;
  readonly result: AuditResult;
  readonly code: string | null;
  readonly correlation: string | null;
}

export interface AuditLog {
  record(event: AuditEvent): Promise<void>;
}
