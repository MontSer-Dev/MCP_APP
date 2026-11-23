// Configuración del servidor HTTP (Parte 6, C1; S2.1): se valida con Zod al arrancar y, si un valor no es
// válido, el servidor no arranca. Los valores por defecto son explícitos y seguros: escucha local y solo
// orígenes locales exactos. El error nombra la variable y nunca repite el valor recibido.
import { z } from "zod";

export interface ServerConfig {
  readonly host: string;
  readonly port: number;
  readonly allowedOrigins: readonly string[];
  readonly allowedHosts: readonly string[];
  readonly maxBodyBytes: number;
  readonly rateLimitPerMinute: number;
  readonly personRateLimitPerMinute: number;
  readonly writeLimitPerMinute: number;
  readonly writeLimitPerDay: number;
}

const DEFAULTS = {
  HOST: "127.0.0.1",
  PORT: "3000",
  ALLOWED_HOSTS: "localhost,127.0.0.1",
  MAX_BODY_BYTES: "65536",
  RATE_LIMIT_PER_MINUTE: "120",
  PERSON_RATE_LIMIT_PER_MINUTE: "60",
  WRITE_LIMIT_PER_MINUTE: "20",
  WRITE_LIMIT_PER_DAY: "200",
} as const;

// Los orígenes locales por defecto siguen al puerto configurado: con PORT=8080, el Inspector local llama
// desde http://localhost:8080. Se normalizan con URL: el origen de un puerto por defecto (80) no lleva
// puerto, y «03000» es el 3000. Si PORT no es válido, su propia validación detiene antes el arranque.
function defaultOrigins(port: string): string {
  if (!/^\d{1,5}$/.test(port) || Number(port) > 65_535) return "";
  return ["localhost", "127.0.0.1"]
    .map((host) => new URL(`http://${host}:${port}`).origin)
    .join(",");
}

const commaList = (item: z.ZodType<string, string>) =>
  z
    .string()
    .transform((lista) => lista.split(",").map((valor) => valor.trim()))
    .pipe(z.array(item).min(1));

// Un origen exacto: http o https, sin ruta, barra final, consulta ni credenciales (H1: mcp-use solo compara
// el nombre del host, así que el middleware propio de la Parte 6 compara este valor completo).
const exactOrigin = z.string().refine((valor) => {
  if (!URL.canParse(valor)) return false;
  const url = new URL(valor);
  return (url.protocol === "http:" || url.protocol === "https:") && url.origin === valor;
});

// Entero decimal sin signo ni espacios dentro de [min, max].
const intInRange = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,9}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

const schema = z.object({
  HOST: z.ipv4(),
  PORT: intInRange(1, 65_535),
  ALLOWED_ORIGINS: commaList(exactOrigin),
  // Nombres de host sin puerto ni esquema: `allowedHosts` de mcp-use no distingue puertos (config.d.ts).
  // En minúsculas: mcp-use compara el Host ya normalizado, y «LOCALHOST» no coincidiría nunca.
  ALLOWED_HOSTS: commaList(z.hostname().transform((host) => host.toLowerCase())),
  // Tamaño máximo del cuerpo (C6, D-2): 64 KB por defecto; entre 1 KB y 1 MB.
  MAX_BODY_BYTES: intInRange(1024, 1_048_576),
  // Límites de peticiones (C7, D-2, AM-14): generales por cliente y minuto; escrituras por persona.
  RATE_LIMIT_PER_MINUTE: intInRange(1, 1_000_000),
  // Parte 7, C9 (L20): peticiones por persona y minuto, menor que el general para que una sola persona no
  // agote el cupo común.
  PERSON_RATE_LIMIT_PER_MINUTE: intInRange(1, 1_000_000),
  WRITE_LIMIT_PER_MINUTE: intInRange(1, 1_000_000),
  WRITE_LIMIT_PER_DAY: intInRange(1, 1_000_000),
});

type Variable = keyof z.input<typeof schema>;

export function loadServerConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const resultado = schema.safeParse({
    HOST: env.HOST ?? DEFAULTS.HOST,
    PORT: env.PORT ?? DEFAULTS.PORT,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS ?? defaultOrigins(env.PORT ?? DEFAULTS.PORT),
    ALLOWED_HOSTS: env.ALLOWED_HOSTS ?? DEFAULTS.ALLOWED_HOSTS,
    MAX_BODY_BYTES: env.MAX_BODY_BYTES ?? DEFAULTS.MAX_BODY_BYTES,
    RATE_LIMIT_PER_MINUTE: env.RATE_LIMIT_PER_MINUTE ?? DEFAULTS.RATE_LIMIT_PER_MINUTE,
    PERSON_RATE_LIMIT_PER_MINUTE:
      env.PERSON_RATE_LIMIT_PER_MINUTE ?? DEFAULTS.PERSON_RATE_LIMIT_PER_MINUTE,
    WRITE_LIMIT_PER_MINUTE: env.WRITE_LIMIT_PER_MINUTE ?? DEFAULTS.WRITE_LIMIT_PER_MINUTE,
    WRITE_LIMIT_PER_DAY: env.WRITE_LIMIT_PER_DAY ?? DEFAULTS.WRITE_LIMIT_PER_DAY,
  });
  if (!resultado.success) {
    const variable = resultado.error.issues[0]?.path[0] as Variable;
    throw new Error(`El servidor no está configurado: ${variable}.`);
  }
  const datos = resultado.data;
  return {
    host: datos.HOST,
    port: datos.PORT,
    allowedOrigins: datos.ALLOWED_ORIGINS,
    allowedHosts: datos.ALLOWED_HOSTS,
    maxBodyBytes: datos.MAX_BODY_BYTES,
    rateLimitPerMinute: datos.RATE_LIMIT_PER_MINUTE,
    personRateLimitPerMinute: datos.PERSON_RATE_LIMIT_PER_MINUTE,
    writeLimitPerMinute: datos.WRITE_LIMIT_PER_MINUTE,
    writeLimitPerDay: datos.WRITE_LIMIT_PER_DAY,
  };
}
