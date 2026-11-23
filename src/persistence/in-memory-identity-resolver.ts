// Traducción de identidad en memoria (Parte 7, C5; decisión D-2): se pierde al reiniciar, como el repositorio
// en memoria, hasta que la Parte 8 conecte PostgreSQL. El alta se registra antes de cualquier espera, así
// que dos primeros accesos simultáneos reciben el mismo identificador.
import { randomUUID } from "node:crypto";
import type { CallerIdentity } from "../auth/caller-identity.ts";
import type { IdentityResolver } from "../auth/identity-resolver.ts";

export interface InMemoryIdentityResolverOptions {
  /** Se llama una vez por cada identidad nueva (por ejemplo, para las tareas de demostración). */
  readonly onProvisioned?: (tecnicoId: string) => Promise<void>;
}

export class InMemoryIdentityResolver implements IdentityResolver {
  private readonly ids = new Map<string, string>();

  constructor(private readonly options: InMemoryIdentityResolverOptions = {}) {}

  async resolve(identity: CallerIdentity): Promise<string> {
    // JSON de la tupla como clave: ningún par distinto de textos produce la misma clave.
    const clave = JSON.stringify([identity.issuer, identity.subject]);
    const existente = this.ids.get(clave);
    if (existente !== undefined) return existente;
    const nuevo = randomUUID();
    this.ids.set(clave, nuevo);
    await this.options.onProvisioned?.(nuevo);
    return nuevo;
  }
}
