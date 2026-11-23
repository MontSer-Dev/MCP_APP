// Parte 7, C5: traducción de identidad en memoria (D-2: hasta la Parte 8). Cumple el contrato común y avisa
// una sola vez de cada alta (para las tareas de demostración, LOCAL_DEMO_DATA).
import { describe, expect, it, vi } from "vitest";
import { InMemoryIdentityResolver } from "../../src/persistence/in-memory-identity-resolver.ts";
import { identityResolverContract } from "./identity-resolver-contract.ts";

identityResolverContract(() => new InMemoryIdentityResolver());

describe("traducción de identidad en memoria", () => {
  it("avisa de cada alta una sola vez, con el identificador interno", async () => {
    const onProvisioned = vi.fn(async () => {});
    const resolver = new InMemoryIdentityResolver({ onProvisioned });
    const tupla = { issuer: "http://localhost:8180/realms/prueba", subject: "sintetico-1" };

    const id = await resolver.resolve(tupla);
    await resolver.resolve(tupla);

    expect(onProvisioned).toHaveBeenCalledOnce();
    expect(onProvisioned).toHaveBeenCalledWith(id);
  });
});
