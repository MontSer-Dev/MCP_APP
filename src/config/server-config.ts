// Configuración del servidor HTTP (Parte 6, C1; S2.1): se valida con Zod al arrancar y, si un valor no es
// válido, el servidor no arranca. Los valores por defecto son explícitos y seguros: escucha local y solo
// orígenes locales exactos. El error nombra la variable y nunca repite el valor recibido.
import { z } from "zod";

export interface ServerConfig {
  readonly host: string;
  readonly port: number;
  readonly allowedOrigins: readonly string[];
  readonly allowedHosts: readonly string[];
}

const DEFAULTS = {
  HOST: "127.0.0.1",
  PORT: "3000",
  ALLOWED_HOSTS: "localhost,127.0.0.1",
} as const;

// Los orígenes locales por defecto siguen al puerto configurado: con PORT=8080, el Inspector local llama
// desde http://localhost:8080. Si PORT no es válido, su propia validación detiene el arranque.
const defaultOrigins = (port: string): string =>
  `http://localhost:${port},http://127.0.0.1:${port}`;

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

const schema = z.object({
  HOST: z.ipv4(),
  PORT: z
    .string()
    .regex(/^\d{1,5}$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(65_535)),
  ALLOWED_ORIGINS: commaList(exactOrigin),
  // Nombres de host sin puerto ni esquema: `allowedHosts` de mcp-use no distingue puertos (config.d.ts).
  // En minúsculas: mcp-use compara el Host ya normalizado, y «LOCALHOST» no coincidiría nunca.
  ALLOWED_HOSTS: commaList(z.hostname().transform((host) => host.toLowerCase())),
});

type Variable = keyof z.input<typeof schema>;

export function loadServerConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const resultado = schema.safeParse({
    HOST: env.HOST ?? DEFAULTS.HOST,
    PORT: env.PORT ?? DEFAULTS.PORT,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS ?? defaultOrigins(env.PORT ?? DEFAULTS.PORT),
    ALLOWED_HOSTS: env.ALLOWED_HOSTS ?? DEFAULTS.ALLOWED_HOSTS,
  });
  if (!resultado.success) {
    const variable = resultado.error.issues[0]?.path[0] as Variable;
    throw new Error(`El servidor no está configurado: ${variable}.`);
  }
  const { HOST, PORT, ALLOWED_ORIGINS, ALLOWED_HOSTS } = resultado.data;
  return { host: HOST, port: PORT, allowedOrigins: ALLOWED_ORIGINS, allowedHosts: ALLOWED_HOSTS };
}
