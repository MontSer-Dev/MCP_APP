// Permisos de descarga. El servidor emite un código opaco de 256 bits (43 caracteres base64url), ligado a
// quien lo pidió, que caduca pronto y sirve una sola vez. `peek` mira sin gastar (para mostrar la página de
// inicio de sesión); `consume` devuelve y borra en el mismo paso síncrono, así que dos usos simultáneos no
// pueden pasar los dos. Todo vive en memoria y el módulo no depende de mcp-use, de PostgreSQL ni de Zod.
// Los errores llevan un mensaje fijo: nunca repiten el código ni el propietario recibidos.
import { randomBytes as randomBytesDeNode } from "node:crypto";

export interface DownloadGrant<T> {
  readonly owner: string;
  readonly payload: T;
}

export interface DownloadGrantsOptions {
  readonly now?: () => number;
  readonly ttlMs?: number;
  readonly maxEntries?: number;
  readonly randomBytes?: (n: number) => Uint8Array;
}

export interface DownloadGrants<T> {
  create(owner: string, payload: T): string;
  peek(code: string): DownloadGrant<T> | null;
  consume(code: string): DownloadGrant<T> | null;
  size(): number;
}

interface Guardado<T> {
  readonly grant: DownloadGrant<T>;
  readonly expiresAt: number;
}

const TTL_POR_DEFECTO_MS = 60_000;
const MAX_POR_DEFECTO = 1_000;
const BYTES_DEL_CODIGO = 32;
// 32 bytes en base64url sin relleno son exactamente 43 caracteres.
const FORMATO_DEL_CODIGO = /^[A-Za-z0-9_-]{43}$/;

export function createDownloadGrants<T>(options: DownloadGrantsOptions = {}): DownloadGrants<T> {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? TTL_POR_DEFECTO_MS;
  const maxEntries = options.maxEntries ?? MAX_POR_DEFECTO;
  const generar = options.randomBytes ?? randomBytesDeNode;
  // Un Map no confunde claves como `__proto__` con propiedades heredadas; además el formato se valida antes.
  const guardados = new Map<string, Guardado<T>>();

  const caducado = (entrada: Guardado<T>): boolean => now() >= entrada.expiresAt;

  const descartarCaducados = (): void => {
    for (const [codigo, entrada] of guardados) {
      if (caducado(entrada)) guardados.delete(codigo);
    }
  };

  // Devuelve la entrada viva o null; si estaba caducada la borra.
  const buscar = (code: string): Guardado<T> | null => {
    if (typeof code !== "string" || !FORMATO_DEL_CODIGO.test(code)) return null;
    const entrada = guardados.get(code);
    if (entrada === undefined) return null;
    if (caducado(entrada)) {
      guardados.delete(code);
      return null;
    }
    return entrada;
  };

  return {
    create(owner, payload) {
      if (typeof owner !== "string" || owner === "") throw new Error("Propietario no válido.");
      descartarCaducados();
      if (guardados.size >= maxEntries) throw new Error("Demasiadas descargas pendientes.");
      const codigo = Buffer.from(generar(BYTES_DEL_CODIGO)).toString("base64url");
      guardados.set(codigo, { grant: { owner, payload }, expiresAt: now() + ttlMs });
      return codigo;
    },

    peek(code) {
      return buscar(code)?.grant ?? null;
    },

    consume(code) {
      const entrada = buscar(code);
      if (entrada === null) return null;
      guardados.delete(code);
      return entrada.grant;
    },

    size() {
      descartarCaducados();
      return guardados.size;
    },
  };
}
