// Configuración de la persistencia (Parte 8, A1; decisión L3). PERSISTENCE es obligatoria y no tiene valor
// por defecto: «postgres» para el servidor real y «memory» solo para pruebas y demostraciones (la
// configuración de producción la rechaza). Con PostgreSQL, cada rol tiene su propio usuario: el de la
// aplicación no puede leer las identidades (D6), así que tampoco puede ser el mismo usuario. Las
// migraciones (A2) usan el rol de migraciones y el de identidad, nunca el de la aplicación. Se valida con
// Zod al arrancar; el error nombra la variable y nunca repite el valor recibido (podría ser una contraseña).
import { z } from "zod";

export interface DatabaseConnection {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
}

export type PersistenceConfig =
  | { readonly kind: "memory" }
  | {
      readonly kind: "postgres";
      readonly app: DatabaseConnection;
      readonly identity: DatabaseConnection;
    };

export interface MigrationConfig {
  readonly migrator: DatabaseConnection;
  readonly identity: DatabaseConnection;
}

// Nombre de máquina o IP, sin esquema, ruta ni espacios.
const host = z
  .string()
  .min(1)
  .max(253)
  .regex(/^[A-Za-z0-9.-]+$/);
const port = z
  .string()
  .regex(/^\d{1,5}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(65_535));
// Identificador de PostgreSQL sin comillas: minúsculas, dígitos y guion bajo, hasta 63 caracteres.
const identifier = z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/);
const password = z.string().min(1).max(1024);

const server = z.object({ DB_HOST: host, DB_PORT: port, DB_NAME: identifier });
const persistence = z.object({ PERSISTENCE: z.enum(["memory", "postgres"]) });

type Env = Readonly<Record<string, string | undefined>>;
type RolePrefix = "APP" | "MIGRATOR" | "IDENTITY";

const notConfigured = (variable: string): Error =>
  new Error(`El servidor no está configurado: ${variable}.`);

// Usuario y contraseña de un rol: las variables `${prefix}_DB_USER` y `${prefix}_DB_PASSWORD`.
function parseRole(prefix: RolePrefix, env: Env): { user: string; password: string } {
  const user = identifier.safeParse(env[`${prefix}_DB_USER`]);
  if (!user.success) throw notConfigured(`${prefix}_DB_USER`);
  const secret = password.safeParse(env[`${prefix}_DB_PASSWORD`]);
  if (!secret.success) throw notConfigured(`${prefix}_DB_PASSWORD`);
  return { user: user.data, password: secret.data };
}

// El servidor de la base, un primer rol y el de identidad, que no pueden ser el mismo usuario.
function parseRoles(
  first: "APP" | "MIGRATOR",
  env: Env,
): { first: DatabaseConnection; identity: DatabaseConnection } {
  const destino = server.safeParse({
    DB_HOST: env.DB_HOST,
    DB_PORT: env.DB_PORT,
    DB_NAME: env.DB_NAME,
  });
  if (!destino.success) throw notConfigured(String(destino.error.issues[0]?.path[0]));
  const comun = {
    host: destino.data.DB_HOST,
    port: destino.data.DB_PORT,
    database: destino.data.DB_NAME,
  };
  const primero = parseRole(first, env);
  const identidad = parseRole("IDENTITY", env);
  if (primero.user === identidad.user) throw notConfigured("IDENTITY_DB_USER");
  return { first: { ...comun, ...primero }, identity: { ...comun, ...identidad } };
}

export function loadPersistenceConfig(env: Env): PersistenceConfig {
  const eleccion = persistence.safeParse({ PERSISTENCE: env.PERSISTENCE });
  if (!eleccion.success) throw notConfigured("PERSISTENCE");
  if (eleccion.data.PERSISTENCE === "memory") return { kind: "memory" };
  const { first, identity } = parseRoles("APP", env);
  return { kind: "postgres", app: first, identity };
}

export function loadMigrationConfig(env: Env): MigrationConfig {
  const { first, identity } = parseRoles("MIGRATOR", env);
  return { migrator: first, identity };
}
