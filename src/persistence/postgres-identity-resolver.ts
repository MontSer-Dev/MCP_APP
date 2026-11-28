// Traducción de identidad en PostgreSQL (Parte 7, C5; decisión D-2): tabla `identity.identities`, accesible
// solo con el rol del servicio de identidad (ALIAS-004). SQL parametrizado. El alta y la lectura van en una
// sentencia; si dos primeros accesos coinciden, el segundo no inserta (ON CONFLICT) y lee la fila del
// primero, como mucho con una segunda lectura. Nunca se guardan tokens (D5).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import type { CallerIdentity } from "../auth/caller-identity.ts";
import type { IdentityResolver } from "../auth/identity-resolver.ts";

const RESOLVE = `
  WITH nueva AS (
    INSERT INTO identity.identities (issuer, subject, tecnico_id) VALUES ($1, $2, $3)
    ON CONFLICT (issuer, subject) DO NOTHING
    RETURNING tecnico_id
  )
  SELECT tecnico_id FROM nueva
  UNION ALL
  SELECT tecnico_id FROM identity.identities WHERE issuer = $1 AND subject = $2
  LIMIT 1`;

export class PostgresIdentityResolver implements IdentityResolver {
  // Sin «parámetro de propiedad»: el comando de equipos lo carga con Node sin compilar
  // (test/import/strip-only-syntax.test.ts).
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async resolve(identity: CallerIdentity): Promise<string> {
    const { rows } = await this.pool.query<{ tecnico_id: string }>(RESOLVE, [
      identity.issuer,
      identity.subject,
      randomUUID(),
    ]);
    const fila = rows[0] ?? (await this.read(identity));
    if (fila === undefined) throw new Error("Identity mapping could not be resolved");
    return fila.tecnico_id;
  }

  // Si otro primer acceso simultáneo insertó la fila, el INSERT de arriba no inserta y su SELECT no la ve
  // (usa la instantánea tomada al empezar la sentencia). Una sentencia nueva ya ve la fila confirmada.
  private async read(identity: CallerIdentity): Promise<{ tecnico_id: string } | undefined> {
    const { rows } = await this.pool.query<{ tecnico_id: string }>(
      "SELECT tecnico_id FROM identity.identities WHERE issuer = $1 AND subject = $2",
      [identity.issuer, identity.subject],
    );
    return rows[0];
  }
}
