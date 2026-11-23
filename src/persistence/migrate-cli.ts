// Comando de migraciones (Parte 8, A2): `npm run migrate` (Node ejecuta TypeScript directamente). Lee la
// configuración del entorno (rol de migraciones y rol de identidad, nunca el de la aplicación), aplica
// todas las migraciones y termina. Se ejecuta antes de arrancar el servidor, como paso aparte.
// Siempre ejecuta main() al cargarse, como audit-gate-cli.ts. Los errores hacia fuera son genéricos: nunca
// el mensaje de PostgreSQL ni datos de la conexión (usuario, base, máquina o contraseña).
import pg from "pg";
import { loadMigrationConfig, type DatabaseConnection } from "../config/database-config.ts";
import { migrateAll } from "./migrate-all.ts";

// Un intento de conexión no debe colgar el despliegue: si la base no responde, falla pronto.
const CONNECTION_TIMEOUT_MS = 10_000;

function poolFor(connection: DatabaseConnection): pg.Pool {
  const pool = new pg.Pool({
    ...connection,
    max: 1,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  // Un error de una conexión inactiva no debe tumbar el proceso con el mensaje de PostgreSQL a la vista
  // (aviso ADV-6 del verificador): se informa de forma genérica y el comando termina con error.
  pool.on("error", () => {
    console.error("No se pudieron aplicar las migraciones.");
    process.exitCode = 1;
  });
  return pool;
}

async function main(): Promise<number> {
  let config;
  try {
    config = loadMigrationConfig(process.env);
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  const migrator = poolFor(config.migrator);
  const identity = poolFor(config.identity);
  try {
    const aplicadas = await migrateAll({ migrator, identity });
    console.log(`Migraciones de app aplicadas: ${String(aplicadas.app.length)}`);
    for (const nombre of aplicadas.app) console.log(`  ${nombre}`);
    console.log(`Migraciones de identity aplicadas: ${String(aplicadas.identity.length)}`);
    for (const nombre of aplicadas.identity) console.log(`  ${nombre}`);
    return 0;
  } catch (error) {
    // Solo el código de error de PostgreSQL (por ejemplo, 28P01), que no contiene datos.
    const codigo = (error as { code?: unknown }).code;
    const detalle = typeof codigo === "string" && /^[A-Z0-9_]{1,32}$/.test(codigo) ? codigo : "";
    console.error(
      `No se pudieron aplicar las migraciones.${detalle ? ` Código: ${detalle}.` : ""}`,
    );
    return 1;
  } finally {
    await Promise.allSettled([migrator.end(), identity.end()]);
  }
}

process.exitCode = await main();
