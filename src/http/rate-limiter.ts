// Contador de peticiones por clave en ventanas fijas (Parte 6, C7; S2.6, AM-08 y AM-14). En memoria, como
// el resto de la Etapa 1. Una petición bloqueada no cuenta ni alarga la ventana. Para que la memoria no
// crezca sin límite, como mucho una vez por ventana se eliminan las claves cuya ventana ya terminó.
export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface RateLimiter {
  hit(key: string): RateLimitDecision;
  size(): number;
}

interface Ventana {
  readonly empieza: number;
  cuenta: number;
}

export function createRateLimiter(options: {
  readonly limit: number;
  readonly windowMs: number;
  readonly now?: () => number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const now = options.now ?? Date.now;
  const ventanas = new Map<string, Ventana>();
  let ultimaLimpieza = now();

  function limpiar(ahora: number): void {
    if (ahora - ultimaLimpieza < windowMs) return;
    ultimaLimpieza = ahora;
    for (const [clave, ventana] of ventanas) {
      if (ahora - ventana.empieza >= windowMs) ventanas.delete(clave);
    }
  }

  return {
    hit(key) {
      const ahora = now();
      limpiar(ahora);
      const actual = ventanas.get(key);
      if (actual === undefined || ahora - actual.empieza >= windowMs) {
        ventanas.set(key, { empieza: ahora, cuenta: 1 });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (actual.cuenta >= limit) {
        const restante = actual.empieza + windowMs - ahora;
        return { allowed: false, retryAfterSeconds: Math.ceil(restante / 1000) };
      }
      actual.cuenta += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    },
    size: () => ventanas.size,
  };
}
