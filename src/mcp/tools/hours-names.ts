// Nombres para las consultas de horas (cierre de la Parte 13; D1): título de tarea, nombres de catálogo y número de
// presupuesto. Los ids vienen de filas que el servicio de horas ya autorizó para el rol (conjunto visible); aquí solo
// se les pone nombre. Las lecturas se agrupan por id (cada id se pide una vez). Sin «parámetros de propiedad».
import type { CatalogKind } from "../../domain/catalog/entities.ts";
import type { Task } from "../../domain/task.ts";
import type { CatalogNameKind, NameLookup } from "../hours-contracts.ts";

export interface NameLookupDeps {
  readonly tasks: {
    findByIds(ids: readonly string[]): Promise<readonly Pick<Task, "id" | "title">[]>;
  };
  readonly catalog: {
    find(kind: CatalogKind, id: string): Promise<{ readonly name: string } | null>;
    findBudget(id: string): Promise<{ readonly number: string } | null>;
  };
}

const unique = (ids: readonly string[]): string[] => [...new Set(ids)];

export function createNameLookup(deps: NameLookupDeps): NameLookup {
  async function collect(
    ids: readonly string[],
    read: (id: string) => Promise<string | null>,
  ): Promise<ReadonlyMap<string, string>> {
    const found = await Promise.all(unique(ids).map(async (id) => [id, await read(id)] as const));
    return new Map(found.flatMap(([id, name]) => (name === null ? [] : [[id, name] as const])));
  }
  return {
    async taskTitles(ids) {
      if (ids.length === 0) return new Map();
      const tasks = await deps.tasks.findByIds(unique(ids));
      return new Map(tasks.map((task) => [task.id, task.title] as const));
    },
    catalogNames(kind: CatalogNameKind, ids) {
      return collect(ids, async (id) => (await deps.catalog.find(kind, id))?.name ?? null);
    },
    budgetNumbers(ids) {
      return collect(ids, async (id) => (await deps.catalog.findBudget(id))?.number ?? null);
    },
  };
}
