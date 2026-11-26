// HoursUsage en memoria (Parte 12, S10), para pruebas rápidas y el modo «memory». Lee las sesiones y las
// tareas a través de funciones que devuelven una copia del estado actual (así se ve siempre lo último). Debe
// pasar el mismo contrato que la versión PostgreSQL.
import type { HoursOwnerKind, HoursUsage } from "../domain/catalog/catalog-repository.ts";
import type { TechnicianDirectory } from "../domain/hours/hours-ports.ts";
import type { WorkSession } from "../domain/sessions/session.ts";
import type { LinkField, Task } from "../domain/task.ts";

const LINK_OF: Record<HoursOwnerKind, LinkField> = {
  cliente: "clientId",
  subcliente: "subclientId",
  proyecto: "projectId",
  bloque: "blockId",
  presupuesto: "budgetId",
};

export class InMemoryHoursUsage implements HoursUsage {
  constructor(
    private readonly sessions: () => readonly WorkSession[],
    private readonly tasks: () => readonly Task[],
  ) {}

  // Hay horas si alguna sesión NO anulada pertenece a una tarea (también borrada) vinculada a ese elemento.
  hasHours(kind: HoursOwnerKind, id: string): Promise<boolean> {
    const link = LINK_OF[kind];
    const linked = new Set(
      this.tasks()
        .filter((task) => task[link] === id)
        .map((task) => task.id),
    );
    return Promise.resolve(
      this.sessions().some((s) => s.deletedAt === null && linked.has(s.taskId)),
    );
  }
}

// Técnicos con alguna sesión no anulada.
export class InMemoryTechnicianDirectory implements TechnicianDirectory {
  constructor(private readonly sessions: () => readonly WorkSession[]) {}

  listTechnicianIds(): Promise<readonly string[]> {
    return Promise.resolve([
      ...new Set(
        this.sessions()
          .filter((s) => s.deletedAt === null)
          .map((s) => s.ownerId),
      ),
    ]);
  }
}
