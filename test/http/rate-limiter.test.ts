// Parte 6, C7: contador de peticiones por clave en ventanas fijas, con reloj inyectable. Lo usan el límite
// general por cliente y el de escrituras por persona (S2.6, AM-14). La memoria no crece sin límite: las
// claves caducadas se eliminan.
import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../../src/http/rate-limiter.ts";

function reloj(inicio = 1_000_000) {
  let ahora = inicio;
  return {
    now: () => ahora,
    avanzar: (ms: number) => {
      ahora += ms;
    },
  };
}

describe("contador de peticiones por ventana fija", () => {
  it("permite hasta el límite y bloquea la siguiente, con los segundos que faltan", () => {
    const r = reloj();
    const limitador = createRateLimiter({ limit: 3, windowMs: 60_000, now: r.now });

    expect([1, 2, 3].map(() => limitador.hit("a").allowed)).toEqual([true, true, true]);
    r.avanzar(15_000);
    expect(limitador.hit("a")).toEqual({ allowed: false, retryAfterSeconds: 45 });
  });

  it("al terminar la ventana vuelve a permitir", () => {
    const r = reloj();
    const limitador = createRateLimiter({ limit: 1, windowMs: 60_000, now: r.now });
    limitador.hit("a");

    r.avanzar(60_000);

    expect(limitador.hit("a").allowed).toBe(true);
  });

  it("cada clave tiene su propio contador", () => {
    const limitador = createRateLimiter({ limit: 1, windowMs: 60_000, now: reloj().now });
    limitador.hit("a");

    expect(limitador.hit("b").allowed).toBe(true);
    expect(limitador.hit("a").allowed).toBe(false);
  });

  it("una petición bloqueada no alarga la ventana", () => {
    const r = reloj();
    const limitador = createRateLimiter({ limit: 1, windowMs: 60_000, now: r.now });
    limitador.hit("a");
    r.avanzar(59_000);
    limitador.hit("a");

    r.avanzar(1_000);

    expect(limitador.hit("a").allowed).toBe(true);
  });

  it("elimina las claves caducadas para no crecer sin límite", () => {
    const r = reloj();
    const limitador = createRateLimiter({ limit: 1, windowMs: 60_000, now: r.now });
    for (let i = 0; i < 100; i += 1) limitador.hit(`cliente-${String(i)}`);
    expect(limitador.size()).toBe(100);

    r.avanzar(60_000);
    limitador.hit("nuevo");

    expect(limitador.size()).toBe(1);
  });
});
