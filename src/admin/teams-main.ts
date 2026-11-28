// Composición real del comando `equipos` con PostgreSQL (cierre de la Parte 13; D15). Es el punto de entrada del
// servicio `equipos` del perfil `operaciones` de deploy/docker-compose.yml. Siempre ejecuta main() al cargarse, como
// src/import/main.ts. NO la importa ninguna prueba: la lógica está en teams-cli.ts y se prueba con puertos en memoria.
//
// Credenciales: DOS roles, y solo este servicio los recibe juntos. El de la APLICACIÓN (INSERT, SELECT y UPDATE en
// `app`) para registrar usuarios y escribir las asociaciones, y el de IDENTIDAD para traducir el `sub` de Keycloak al
// identificador interno (`identity.identities`). Nunca el de migraciones. El emisor sale de OAUTH_ISSUER (el mismo
// que usa el servidor), no de ningún argumento.
import pg from "pg";
import { loadPersistenceConfig } from "../config/database-config.ts";
import { PostgresIdentityResolver } from "../persistence/postgres-identity-resolver.ts";
import { PostgresTeamRepository } from "../persistence/postgres-team-repository.ts";
import { PostgresUserRegistry } from "../persistence/postgres-user-registry.ts";
import { randomUUID } from "node:crypto";
import { EXIT_CODES, runTeamsCli } from "./teams-cli.ts";

// Un intento de conexión no debe colgar el comando: si la base no responde, falla pronto.
const CONNECTION_TIMEOUT_MS = 10_000;

async function main(): Promise<number> {
  const issuer = process.env.OAUTH_ISSUER;
  let config;
  try {
    if (issuer === undefined || issuer === "") throw new Error("Falta OAUTH_ISSUER.");
    config = loadPersistenceConfig({ ...process.env, PERSISTENCE: "postgres" });
    if (config.kind !== "postgres")
      throw new Error("El servidor no está configurado: PERSISTENCE.");
  } catch (error) {
    // Estos errores nombran la variable que falta y nunca repiten su valor.
    process.stderr.write(
      `${error instanceof Error ? error.message : "Configuración no válida."}\n`,
    );
    return EXIT_CODES.failed;
  }

  const options = { max: 1, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS };
  const app = new pg.Pool({ ...config.app, ...options });
  const identity = new pg.Pool({ ...config.identity, ...options });
  // Un error de una conexión inactiva no debe imprimir el mensaje de PostgreSQL (puede nombrar usuario o base).
  for (const pool of [app, identity]) {
    pool.on("error", () => {
      process.stderr.write("Error de conexión con la base de datos.\n");
      process.exitCode = EXIT_CODES.failed;
    });
  }
  try {
    return await runTeamsCli(process.argv.slice(2), {
      identity: new PostgresIdentityResolver(identity),
      issuer,
      registry: new PostgresUserRegistry(app),
      teams: new PostgresTeamRepository(app),
      today: () => new Date().toISOString().slice(0, 10),
      newId: randomUUID,
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  } finally {
    await app.end();
    await identity.end();
  }
}

process.exitCode = await main();
