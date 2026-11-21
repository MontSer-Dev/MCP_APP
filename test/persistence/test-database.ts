// Conexión a la base de datos de pruebas (Parte 3, opción B). En el contenedor no hace falta contraseña:
// la base mcp_app_test acepta a sus tres roles solo desde la red interna (03-test-database-hba.sh). En
// la CI, TEST_PGHOST y TEST_PGPASSWORD (efímera) llegan desde ci.yml.
import pg from "pg";

const connection = {
  host: process.env.TEST_PGHOST ?? "db",
  port: 5432,
  database: "mcp_app_test",
  password: process.env.TEST_PGPASSWORD,
};

// Rol de la aplicación: solo lee y escribe datos.
export const appPool = (max?: number): pg.Pool =>
  new pg.Pool({ ...connection, user: "test_app", ...(max === undefined ? {} : { max }) });

// Rol de migraciones: dueño del esquema app; crea tablas y limpia entre pruebas.
export const migratorPool = (): pg.Pool => new pg.Pool({ ...connection, user: "test_migrator" });

// Rol del servicio de identidad: dueño del esquema identity; el de la aplicación no puede leerlo.
export const identityPool = (): pg.Pool => new pg.Pool({ ...connection, user: "test_identity" });
