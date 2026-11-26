// Composición real del comando de importación con PostgreSQL (Parte 11, T8). Es el punto de entrada de
// `npm run importar:catalogos` y del servicio `importar` del perfil `operaciones` de deploy/docker-compose.yml.
// Siempre ejecuta main() al cargarse, como src/persistence/migrate-cli.ts. NO la importa ninguna prueba: la
// lógica del comando está en cli.ts y se prueba con el repositorio en memoria. Este fichero NO se ha ejecutado
// contra ninguna base (la prueba de extremo a extremo con PostgreSQL queda para después).
//
// Credenciales: el ROL DE LA APLICACIÓN (APP_DB_USER y APP_DB_PASSWORD), que solo tiene INSERT, SELECT y UPDATE;
// nunca el de migraciones ni el de identidad. La configuración común (`loadPersistenceConfig`) exige también un
// rol de identidad distinto, pero este comando no lo usa y no debe recibir su contraseña: se le da un nombre de
// relleno y una contraseña aleatoria que no sirven para conectar, y el pool de identidad ni se crea.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { loadPersistenceConfig } from "../config/database-config.ts";
import { PostgresCatalogRepository } from "../persistence/postgres-catalog-repository.ts";
import { EXIT_CODES, runImportCli } from "./cli.ts";

// Un intento de conexión no debe colgar el comando: si la base no responde, falla pronto.
const CONNECTION_TIMEOUT_MS = 10_000;

async function main(): Promise<number> {
  let app;
  try {
    const config = loadPersistenceConfig({
      ...process.env,
      PERSISTENCE: "postgres",
      IDENTITY_DB_USER: "sin_rol_de_identidad",
      IDENTITY_DB_PASSWORD: randomUUID(),
    });
    if (config.kind !== "postgres")
      throw new Error("El servidor no está configurado: PERSISTENCE.");
    app = config.app;
  } catch (error) {
    // Estos errores nombran la variable que falta y nunca repiten su valor.
    process.stderr.write(
      `${error instanceof Error ? error.message : "Configuración no válida."}\n`,
    );
    return EXIT_CODES.failed;
  }

  const pool = new pg.Pool({ ...app, max: 1, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
  // Un error de una conexión inactiva no debe imprimir el mensaje de PostgreSQL (puede nombrar usuario o base).
  pool.on("error", () => {
    process.stderr.write("Error de conexión con la base de datos.\n");
    process.exitCode = EXIT_CODES.failed;
  });
  try {
    return await runImportCli(process.argv.slice(2), {
      repository: new PostgresCatalogRepository(pool),
      out: (text) => process.stdout.write(text),
      err: (text) => process.stderr.write(text),
    });
  } finally {
    await pool.end();
  }
}

process.exitCode = await main();
