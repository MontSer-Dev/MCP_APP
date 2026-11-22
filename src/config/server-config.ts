// Configuración del servidor HTTP (Parte 6, C1; S2.1): se valida con Zod al arrancar y, si un valor no es
// válido, el servidor no arranca. Los valores por defecto son explícitos y seguros: escucha local y solo
// orígenes locales exactos. El error nombra la variable y nunca repite el valor recibido.
import { z } from "zod";

export interface ServerConfig {
  readonly host: string;
  readonly port: number;
  readonly allowedOrigins: readonly string[];
}

const DEFAULTS = {
  HOST: "127.0.0.1",
  PORT: "3000",
  ALLOWED_ORIGINS: "http://localhost:3000,http://127.0.0.1:3000",
} as const;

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
  ALLOWED_ORIGINS: z
    .string()
    .transform((lista) => lista.split(",").map((origen) => origen.trim()))
    .pipe(z.array(exactOrigin).min(1)),
});

type Variable = keyof typeof DEFAULTS;

export function loadServerConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const resultado = schema.safeParse({
    HOST: env.HOST ?? DEFAULTS.HOST,
    PORT: env.PORT ?? DEFAULTS.PORT,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS ?? DEFAULTS.ALLOWED_ORIGINS,
  });
  if (!resultado.success) {
    const variable = resultado.error.issues[0]?.path[0] as Variable;
    throw new Error(`El servidor no está configurado: ${variable}.`);
  }
  const { HOST, PORT, ALLOWED_ORIGINS } = resultado.data;
  return { host: HOST, port: PORT, allowedOrigins: ALLOWED_ORIGINS };
}
