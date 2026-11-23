// Configuración de la persistencia (Parte 8, A1; decisión L3). PERSISTENCE es obligatoria y no tiene valor
// por defecto: «postgres» para el servidor real y «memory» solo para pruebas y demostraciones (la
// configuración de producción la rechaza). Con PostgreSQL, cada rol tiene su propio usuario: el de la
// aplicación no puede leer las identidades (D6), así que tampoco puede ser el mismo usuario. Se valida con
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

const persistence = z.object({ PERSISTENCE: z.enum(["memory", "postgres"]) });

const postgres = z
  .object({
    DB_HOST: host,
    DB_PORT: port,
    DB_NAME: identifier,
    APP_DB_USER: identifier,
    APP_DB_PASSWORD: password,
    IDENTITY_DB_USER: identifier,
    IDENTITY_DB_PASSWORD: password,
  })
  .refine((datos) => datos.APP_DB_USER !== datos.IDENTITY_DB_USER, {
    path: ["IDENTITY_DB_USER"],
  });

type Env = Readonly<Record<string, string | undefined>>;

const notConfigured = (error: z.ZodError): Error =>
  new Error(`El servidor no está configurado: ${String(error.issues[0]?.path[0])}.`);

export function loadPersistenceConfig(env: Env): PersistenceConfig {
  const eleccion = persistence.safeParse({ PERSISTENCE: env.PERSISTENCE });
  if (!eleccion.success) throw notConfigured(eleccion.error);
  if (eleccion.data.PERSISTENCE === "memory") return { kind: "memory" };

  const resultado = postgres.safeParse({
    DB_HOST: env.DB_HOST,
    DB_PORT: env.DB_PORT,
    DB_NAME: env.DB_NAME,
    APP_DB_USER: env.APP_DB_USER,
    APP_DB_PASSWORD: env.APP_DB_PASSWORD,
    IDENTITY_DB_USER: env.IDENTITY_DB_USER,
    IDENTITY_DB_PASSWORD: env.IDENTITY_DB_PASSWORD,
  });
  if (!resultado.success) throw notConfigured(resultado.error);
  const datos = resultado.data;
  const comun = { host: datos.DB_HOST, port: datos.DB_PORT, database: datos.DB_NAME };
  return {
    kind: "postgres",
    app: { ...comun, user: datos.APP_DB_USER, password: datos.APP_DB_PASSWORD },
    identity: { ...comun, user: datos.IDENTITY_DB_USER, password: datos.IDENTITY_DB_PASSWORD },
  };
}
