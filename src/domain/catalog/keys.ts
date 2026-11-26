// Claves de unicidad y de parecido de los catálogos (Parte 11, S3.10). Las usan los adaptadores del
// repositorio para decidir qué es «el mismo nombre» y qué es «un nombre parecido», con una sola definición.
//
// - exactKey: la clave que no puede repetirse (nombre exacto dentro de su ámbito).
// - normalizedKey: la clave por la que dos entidades son «parecidas» (sin mayúsculas ni acentos).
// El ámbito es el cliente en los subclientes y el departamento en los bloques; en clientes y proyectos es
// global. El separador es un carácter nulo, que un nombre no puede aportar de forma útil al comparar.
import { type CatalogEntityMap, type CatalogKind } from "./entities.ts";

interface KeyFunctions<E> {
  readonly exact: (entity: E) => string;
  readonly normalized: (entity: E) => string;
}

const KEYS: { readonly [K in CatalogKind]: KeyFunctions<CatalogEntityMap[K]> } = {
  cliente: { exact: (e) => e.name, normalized: (e) => e.normalizedName },
  subcliente: {
    exact: (e) => `${e.clientId}\u0000${e.name}`,
    normalized: (e) => `${e.clientId}\u0000${e.normalizedName}`,
  },
  proyecto: { exact: (e) => e.name, normalized: (e) => e.normalizedName },
  bloque: {
    exact: (e) => `${e.department}\u0000${e.name}`,
    normalized: (e) => `${e.normalizedDepartment}\u0000${e.normalizedName}`,
  },
};

export function exactKey<K extends CatalogKind>(kind: K, entity: CatalogEntityMap[K]): string {
  const keys: KeyFunctions<CatalogEntityMap[K]> = KEYS[kind];
  return keys.exact(entity);
}

export function normalizedKey<K extends CatalogKind>(kind: K, entity: CatalogEntityMap[K]): string {
  const keys: KeyFunctions<CatalogEntityMap[K]> = KEYS[kind];
  return keys.normalized(entity);
}
