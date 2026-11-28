// Registro de usuarios en PostgreSQL (`app.users`, rol de la aplicación: INSERT, SELECT y UPDATE). Sin «parámetros de
// propiedad»: el comando que lo usa se ejecuta con Node sin compilar (test/import/strip-only-syntax.test.ts).
// El siguiente alias se calcula bajo un bloqueo de asesoramiento de la transacción, para que dos altas simultáneas
// no se pisen; la restricción UNIQUE de la tabla lo garantiza además. SQL parametrizado, sin interpolar valores.
import type pg from "pg";
import type { RegisteredUser, UserKind, UserRegistry } from "../domain/user-registry.ts";

// Clave del bloqueo de asesoramiento (cualquier entero fijo, propio de esta operación).
const ALIAS_LOCK = 5_100_001;

const INSERT_USER =
  "INSERT INTO app.users (tecnico_id) VALUES ($1) ON CONFLICT (tecnico_id) DO NOTHING";
const READ_ALIAS = "SELECT alias FROM app.users WHERE tecnico_id = $1";
// lpad recorta si el número tiene más cifras que el ancho: con 10000 o más se escribe sin relleno.
const NEXT_ALIAS = `SELECT 'TEC-' || CASE WHEN n < 10000 THEN lpad(n::text, 4, '0') ELSE n::text END AS alias
  FROM (SELECT coalesce(max(substr(alias, 5)::int), 0) + 1 AS n FROM app.users WHERE alias IS NOT NULL) AS siguiente`;
const SET_ALIAS = "UPDATE app.users SET alias = $2 WHERE tecnico_id = $1 AND alias IS NULL";

export class PostgresUserRegistry implements UserRegistry {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async ensure(tecnicoId: string, kind: UserKind): Promise<RegisteredUser> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [ALIAS_LOCK]);
      await client.query(INSERT_USER, [tecnicoId]);
      let alias =
        (await client.query<{ alias: string | null }>(READ_ALIAS, [tecnicoId])).rows[0]?.alias ??
        null;
      if (alias === null && kind === "tecnico") {
        const next = (await client.query<{ alias: string }>(NEXT_ALIAS)).rows[0]?.alias;
        if (next === undefined) throw new Error("No se pudo calcular el siguiente alias");
        await client.query(SET_ALIAS, [tecnicoId, next]);
        alias = next;
      }
      await client.query("COMMIT");
      return { alias };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
