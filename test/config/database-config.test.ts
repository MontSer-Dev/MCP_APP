// Parte 8, A1 (S8; L3): dónde guarda los datos el servidor se decide con PERSISTENCE, obligatoria y sin
// valor por defecto. Con PostgreSQL, cada rol tiene su usuario (D6: el de la aplicación no lee las
// identidades). El error nombra la variable sin repetir el valor recibido. Valores sintéticos.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadMigrationConfig, loadPersistenceConfig } from "../../src/config/database-config.ts";

// Contraseñas sintéticas generadas en cada ejecución: ningún valor fijo que parezca una credencial.
const CLAVE_APP = `sintetica-${randomUUID()}`;
const CLAVE_IDENTIDAD = `sintetica-${randomUUID()}`;
const CLAVE_MIGRACIONES = `sintetica-${randomUUID()}`;

const POSTGRES = {
  PERSISTENCE: "postgres",
  DB_HOST: "db",
  DB_PORT: "5432",
  DB_NAME: "mcp_app",
  APP_DB_USER: "app_user",
  APP_DB_PASSWORD: CLAVE_APP,
  IDENTITY_DB_USER: "identity_user",
  IDENTITY_DB_PASSWORD: CLAVE_IDENTIDAD,
};

describe("configuración de la persistencia", () => {
  it("con PERSISTENCE=memory no pide nada más", () => {
    expect(loadPersistenceConfig({ PERSISTENCE: "memory" })).toEqual({ kind: "memory" });
  });

  it("con PERSISTENCE=postgres da una conexión por rol", () => {
    const comun = { host: "db", port: 5432, database: "mcp_app" };

    expect(loadPersistenceConfig(POSTGRES)).toEqual({
      kind: "postgres",
      app: { ...comun, user: "app_user", password: CLAVE_APP },
      identity: { ...comun, user: "identity_user", password: CLAVE_IDENTIDAD },
    });
  });

  it.each([undefined, "", "sqlite", "Memory"])("PERSISTENCE=%s no arranca", (valor) => {
    expect(() => loadPersistenceConfig({ ...POSTGRES, PERSISTENCE: valor })).toThrow(
      "El servidor no está configurado: PERSISTENCE.",
    );
  });

  it.each([
    "DB_HOST",
    "DB_PORT",
    "DB_NAME",
    "APP_DB_USER",
    "APP_DB_PASSWORD",
    "IDENTITY_DB_USER",
    "IDENTITY_DB_PASSWORD",
  ] as const)("con postgres y sin %s no arranca", (variable) => {
    const env: Record<string, string | undefined> = { ...POSTGRES, [variable]: undefined };

    expect(() => loadPersistenceConfig(env)).toThrow(
      `El servidor no está configurado: ${variable}.`,
    );
  });

  it.each([
    ["DB_HOST", "db; rm -rf /"],
    ["DB_HOST", "postgres://db"],
    ["DB_PORT", "0"],
    ["DB_PORT", "65536"],
    ["DB_PORT", "5432abc"],
    ["DB_NAME", "mcp-app"],
    ["DB_NAME", "Mcp_App"],
    ["APP_DB_USER", "app user"],
    ["IDENTITY_DB_USER", "a".repeat(64)],
    ["APP_DB_PASSWORD", ""],
    ["IDENTITY_DB_PASSWORD", "x".repeat(1025)],
  ] as const)("rechaza %s = %s sin repetir el valor", (variable, valor) => {
    const intento = () => loadPersistenceConfig({ ...POSTGRES, [variable]: valor });

    expect(intento).toThrow(`El servidor no está configurado: ${variable}.`);
    if (valor.length > 0) expect(intento).not.toThrow(valor);
  });

  it("rechaza que la aplicación y la identidad usen el mismo usuario (D6)", () => {
    const intento = () =>
      loadPersistenceConfig({ ...POSTGRES, IDENTITY_DB_USER: POSTGRES.APP_DB_USER });

    expect(intento).toThrow("El servidor no está configurado: IDENTITY_DB_USER.");
  });

  it("ninguna contraseña aparece en el mensaje de error", () => {
    let mensaje = "";
    try {
      loadPersistenceConfig({ ...POSTGRES, DB_PORT: "no-es-un-puerto" });
    } catch (error) {
      mensaje = (error as Error).message;
    }

    expect(mensaje).not.toContain(POSTGRES.APP_DB_PASSWORD);
    expect(mensaje).not.toContain(POSTGRES.IDENTITY_DB_PASSWORD);
  });
});

// Parte 8, A2 (S5, S8; ADR-002): las migraciones las aplican el rol de migraciones (esquema app) y el de
// identidad (esquema identity), nunca el de la aplicación. Son roles distintos.
const MIGRACIONES = {
  DB_HOST: "db",
  DB_PORT: "5432",
  DB_NAME: "mcp_app",
  MIGRATOR_DB_USER: "migrator_user",
  MIGRATOR_DB_PASSWORD: CLAVE_MIGRACIONES,
  IDENTITY_DB_USER: "identity_user",
  IDENTITY_DB_PASSWORD: CLAVE_IDENTIDAD,
};

describe("configuración de las migraciones", () => {
  it("da una conexión para el rol de migraciones y otra para el de identidad", () => {
    const comun = { host: "db", port: 5432, database: "mcp_app" };

    expect(loadMigrationConfig(MIGRACIONES)).toEqual({
      migrator: { ...comun, user: "migrator_user", password: CLAVE_MIGRACIONES },
      identity: { ...comun, user: "identity_user", password: CLAVE_IDENTIDAD },
    });
  });

  it.each(Object.keys(MIGRACIONES))("sin %s no arranca", (variable) => {
    const env: Record<string, string | undefined> = { ...MIGRACIONES, [variable]: undefined };

    expect(() => loadMigrationConfig(env)).toThrow(`El servidor no está configurado: ${variable}.`);
  });

  it("rechaza que migraciones e identidad usen el mismo usuario", () => {
    const intento = () =>
      loadMigrationConfig({ ...MIGRACIONES, IDENTITY_DB_USER: MIGRACIONES.MIGRATOR_DB_USER });

    expect(intento).toThrow("El servidor no está configurado: IDENTITY_DB_USER.");
  });

  it("no pide las credenciales de la aplicación", () => {
    expect(() => loadMigrationConfig(MIGRACIONES)).not.toThrow();
  });
});
