// Aplica todas las migraciones (Parte 8, A2; ADR-002): el esquema app con el rol de migraciones y el
// esquema identity con el rol de identidad, cada uno dueño de su esquema. Nunca con el rol de la
// aplicación, que solo lee y escribe datos. Lo usa el comando `npm run migrate` (migrate-cli.ts).
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { runMigrations } from "./migrations.ts";

const DIRECTORY = {
  app: fileURLToPath(new URL("../../migrations/app", import.meta.url)),
  identity: fileURLToPath(new URL("../../migrations/identity", import.meta.url)),
};

export interface MigrationPools {
  readonly migrator: pg.Pool;
  readonly identity: pg.Pool;
}

export async function migrateAll(
  pools: MigrationPools,
): Promise<{ app: string[]; identity: string[] }> {
  const app = await runMigrations(pools.migrator, DIRECTORY.app, "app");
  const identity = await runMigrations(pools.identity, DIRECTORY.identity, "identity");
  return { app, identity };
}
