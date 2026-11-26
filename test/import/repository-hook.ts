// Ayudante de pruebas (Parte 11, T8): envuelve un repositorio de catálogos para observar o hacer fallar cada alta
// (`insertAudited`) sin tocar el resto de operaciones.
import {
  type CatalogRepository,
  type InsertResult,
} from "../../src/domain/catalog/catalog-repository.ts";
import { type CatalogKind } from "../../src/domain/catalog/entities.ts";

type Method = (...args: readonly unknown[]) => unknown;

// `beforeInsert` se ejecuta antes de cada alta; si lanza o rechaza, el alta no llega al repositorio.
export function hookInserts(
  inner: CatalogRepository,
  beforeInsert: (kind: CatalogKind) => void | Promise<void>,
): CatalogRepository {
  return new Proxy(inner, {
    get(target, property): unknown {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== "function") return value;
      const method = value as Method;
      if (property === "insertAudited") {
        return async (kind: CatalogKind, ...rest: readonly unknown[]): Promise<InsertResult> => {
          await beforeInsert(kind);
          return (await method.call(target, kind, ...rest)) as InsertResult;
        };
      }
      return method.bind(target);
    },
  });
}
