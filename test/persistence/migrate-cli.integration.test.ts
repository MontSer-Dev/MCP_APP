// Parte 8, A2 (S5, S8): el comando `npm run migrate` aplica las migraciones con la configuración validada
// del entorno. Se ejecuta como proceso aparte, igual que en producción. Contra la base de pruebas, cuyos
// roles no usan contraseña en el contenedor (en la CI, TEST_PGPASSWORD); el valor es sintético.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const CLAVE = process.env.TEST_PGPASSWORD ?? "clave-sintetica-sin-uso";

const ENTORNO = {
  DB_HOST: process.env.TEST_PGHOST ?? "db",
  DB_PORT: "5432",
  DB_NAME: "mcp_app_test",
  MIGRATOR_DB_USER: "test_migrator",
  MIGRATOR_DB_PASSWORD: CLAVE,
  IDENTITY_DB_USER: "test_identity",
  IDENTITY_DB_PASSWORD: CLAVE,
};

const migrar = (env: Record<string, string | undefined>) =>
  spawnSync(process.execPath, ["src/persistence/migrate-cli.ts"], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, ...env },
  });

describe("comando de migraciones", () => {
  it("con la configuración completa aplica las migraciones y termina bien", () => {
    const ejecucion = migrar(ENTORNO);

    expect(ejecucion.status).toBe(0);
    expect(ejecucion.stdout).toContain("Migraciones de app aplicadas:");
    expect(ejecucion.stdout).toContain("Migraciones de identity aplicadas:");
  });

  it("sin configuración no conecta, termina con error y nombra la variable", () => {
    const ejecucion = migrar({ ...ENTORNO, DB_HOST: undefined });

    expect(ejecucion.status).toBe(1);
    expect(ejecucion.stderr).toContain("El servidor no está configurado: DB_HOST.");
  });

  it("si la base no responde, termina con un error genérico sin datos de la conexión", () => {
    const ejecucion = migrar({ ...ENTORNO, DB_HOST: "127.0.0.1", DB_PORT: "1" });

    expect(ejecucion.status).toBe(1);
    expect(ejecucion.stderr).toContain("No se pudieron aplicar las migraciones.");
    for (const dato of ["test_migrator", "test_identity", "mcp_app_test", CLAVE]) {
      expect(ejecucion.stderr + ejecucion.stdout).not.toContain(dato);
    }
  });

  // El mensaje de PostgreSQL para un rol inexistente incluye su nombre: el comando no lo repite.
  it("si PostgreSQL rechaza la conexión, no repite su mensaje (que nombra el rol)", () => {
    const ejecucion = migrar({ ...ENTORNO, MIGRATOR_DB_USER: "zz_rol_sintetico_inexistente" });

    expect(ejecucion.status).toBe(1);
    expect(ejecucion.stderr).toContain("No se pudieron aplicar las migraciones.");
    expect(ejecucion.stderr + ejecucion.stdout).not.toContain("zz_rol_sintetico_inexistente");
  });
});
