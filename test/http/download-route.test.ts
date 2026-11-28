// Rutas web de la descarga del informe (cierre de la Parte 13): GET /descargas/<código> (empieza el inicio de sesión en
// el navegador) y GET /descargas/retorno (Keycloak devuelve a la persona y se entrega el archivo). Son rutas SIN la
// cabecera Authorization (la abre el navegador): la protección es el permiso de un solo uso más la comprobación de que
// la persona que inicia sesión es la que pidió el informe. Respuestas siempre genéricas y con cabeceras seguras.
// Datos sintéticos; el inicio de sesión y la entrega se simulan (sus pruebas están en test/security y test/mcp).
import { describe, expect, it, vi } from "vitest";
import { registerDownloadRoutes } from "../../src/http/download-route.ts";
import type { DownloadLogin } from "../../src/security/download-login.ts";
import { servidorProtegido } from "../auth/protected-server.ts";

const CODIGO = "A".repeat(43);
const KEYCLOAK = "https://localhost/auth/realms/mcp-app/protocol/openid-connect/auth?state=x";
const XLSX = new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3]);

interface Opciones {
  readonly existe?: boolean;
  readonly begin?: DownloadLogin["begin"];
  readonly finish?: DownloadLogin["finish"];
  readonly deliver?: (code: string) => Promise<{ filename: string; bytes: Uint8Array } | null>;
  readonly limite?: number;
  readonly ahora?: () => number;
}

function escenario(o: Opciones = {}) {
  const servidor = servidorProtegido();
  const log = vi.fn();
  const login: DownloadLogin = {
    begin: o.begin ?? (() => ({ location: KEYCLOAK })),
    finish:
      o.finish ??
      (() =>
        Promise.resolve({
          grantCode: CODIGO,
          identity: { issuer: "https://localhost/auth/realms/mcp-app", subject: "sub-sintetico" },
        })),
  };
  registerDownloadRoutes(servidor, {
    grants: {
      peek: (code) =>
        (o.existe ?? true) && code === CODIGO
          ? { owner: "x", payload: { args: { mes: "2026-06" }, role: null } }
          : null,
    },
    login,
    downloads: {
      issue: () => Promise.reject(new Error("no se usa aquí")),
      deliver: (code) =>
        (o.deliver ?? (() => Promise.resolve({ filename: "informe-2026-06.xlsx", bytes: XLSX })))(
          code,
        ),
    },
    internalLog: log,
    limitPerMinute: o.limite ?? 30,
    ...(o.ahora === undefined ? {} : { now: o.ahora }),
  });
  const pedir = (ruta: string, cabeceras: Record<string, string> = {}, metodo = "GET") =>
    servidor.fetch(
      new Request(`http://localhost${ruta}`, {
        method: metodo,
        headers: { host: "localhost", ...cabeceras },
      }),
    );
  return { pedir, log };
}

function seguro(r: Response): void {
  expect(r.headers.get("cache-control")).toBe("no-store");
  expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  expect(r.headers.get("referrer-policy")).toBe("no-referrer");
}

describe("GET /descargas/<código>: empezar el inicio de sesión", () => {
  it("con un permiso vivo redirige a Keycloak sin pedir ninguna cabecera Authorization", async () => {
    const { pedir } = escenario();

    const r = await pedir(`/descargas/${CODIGO}`);

    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(KEYCLOAK);
    seguro(r);
  });

  it("no pone el código en la dirección a la que redirige: eso lo decide el inicio de sesión", async () => {
    const begin = vi.fn(() => ({ location: KEYCLOAK }));
    const { pedir } = escenario({ begin });

    await pedir(`/descargas/${CODIGO}`);

    expect(begin).toHaveBeenCalledExactlyOnceWith(CODIGO);
  });

  it.each([
    ["inventado", "B".repeat(43)],
    ["demasiado corto", "abc"],
    ["con caracteres no válidos", "..%2F..%2Fetc%2Fpasswd"],
    ["enorme", "A".repeat(5000)],
  ])("un código %s responde 404 genérico y no redirige", async (_caso, codigo) => {
    const { pedir } = escenario();

    const r = await pedir(`/descargas/${codigo}`);

    expect(r.status).toBe(404);
    expect(r.headers.get("location")).toBeNull();
    expect(await r.text()).toBe("Enlace no válido o caducado.");
    seguro(r);
  });

  it("un permiso caducado o gastado responde igual que uno inventado (no se sabe si existió)", async () => {
    const vivo = escenario({ existe: true });
    const muerto = escenario({ existe: false });

    const a = await vivo.pedir(`/descargas/${"B".repeat(43)}`);
    const b = await muerto.pedir(`/descargas/${CODIGO}`);

    expect([a.status, b.status]).toEqual([404, 404]);
    expect(await a.text()).toBe(await b.text());
  });

  it("si no se puede empezar el inicio de sesión responde 503 genérico sin detalle", async () => {
    const { pedir, log } = escenario({
      begin: () => {
        throw new Error("detalle interno: demasiados pendientes");
      },
    });

    const r = await pedir(`/descargas/${CODIGO}`);

    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("detalle interno");
    seguro(r);
    expect(log).toHaveBeenCalled();
  });
});

describe("GET /descargas/retorno: entregar el archivo", () => {
  it("entrega el .xlsx como descarga, sin caché y con el nombre que decide el servidor", async () => {
    const { pedir } = escenario();

    const r = await pedir("/descargas/retorno?state=s&code=c");

    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(r.headers.get("content-disposition")).toBe(
      'attachment; filename="informe-2026-06.xlsx"',
    );
    expect(r.headers.get("content-length")).toBe(String(XLSX.length));
    seguro(r);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(XLSX);
  });

  it("un nombre de archivo con caracteres raros nunca llega a la cabecera tal cual", async () => {
    const { pedir } = escenario({
      deliver: () => Promise.resolve({ filename: 'x"\r\nSet-Cookie: a=b.xlsx', bytes: XLSX }),
    });

    const r = await pedir("/descargas/retorno?state=s&code=c");

    expect(r.status).toBe(500);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(r.headers.get("content-disposition")).toBeNull();
  });

  it("si la persona no coincide (o el permiso se gastó) responde 403 genérico sin archivo", async () => {
    const { pedir } = escenario({ deliver: () => Promise.resolve(null) });

    const r = await pedir("/descargas/retorno?state=s&code=c");

    expect(r.status).toBe(403);
    expect(await r.text()).toBe("No se puede entregar este archivo.");
    expect(r.headers.get("content-disposition")).toBeNull();
    seguro(r);
  });

  it("si el inicio de sesión falla (estado desconocido, repetido, caducado o rechazado) responde 403 genérico", async () => {
    const { pedir } = escenario({ finish: () => Promise.resolve(null) });

    const r = await pedir("/descargas/retorno?state=s&code=c");

    expect(r.status).toBe(403);
    expect(await r.text()).toBe("No se puede entregar este archivo.");
    seguro(r);
  });

  it("sin parámetros, o con el error de Keycloak, no llama a la entrega", async () => {
    const deliver = vi.fn(() => Promise.resolve(null));
    const finish = vi.fn(() => Promise.resolve(null));
    const { pedir } = escenario({ deliver, finish });

    const sin = await pedir("/descargas/retorno");
    const rechazado = await pedir("/descargas/retorno?error=access_denied&state=s");

    expect([sin.status, rechazado.status]).toEqual([403, 403]);
    expect(deliver).not.toHaveBeenCalled();
  });

  it("parámetros repetidos se tratan como un solo valor (el primero) y no rompen nada", async () => {
    const finish = vi.fn(() => Promise.resolve(null));
    const { pedir } = escenario({ finish });

    const r = await pedir("/descargas/retorno?state=a&state=b&code=c&code=d");

    expect(r.status).toBe(403);
    expect(finish).toHaveBeenCalledExactlyOnceWith({ state: "a", code: "c" });
  });

  it("un fallo interno responde 500 genérico, sin detalle, y se anota en el registro interno", async () => {
    const { pedir, log } = escenario({
      deliver: () => Promise.reject(new Error("conexión rechazada en 10.0.0.5")),
    });

    const r = await pedir("/descargas/retorno?state=s&code=c");

    expect(r.status).toBe(500);
    const cuerpo = await r.text();
    expect(cuerpo).toBe("No se pudo preparar la descarga. Inténtalo de nuevo.");
    expect(cuerpo).not.toContain("10.0.0.5");
    expect(JSON.stringify(log.mock.calls)).not.toContain(CODIGO);
    expect(log).toHaveBeenCalled();
    seguro(r);
  });
});

describe("límites y métodos", () => {
  it("limita las peticiones por dirección: pasado el límite responde 429 con Retry-After", async () => {
    const { pedir } = escenario({ limite: 3, ahora: () => 0 });
    const cabeceras = { "x-forwarded-for": "203.0.113.7" };

    const respuestas: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      respuestas.push((await pedir(`/descargas/${"B".repeat(43)}`, cabeceras)).status);
    }

    expect(respuestas).toEqual([404, 404, 404, 429]);
    const r = await pedir(`/descargas/${CODIGO}`, cabeceras);
    expect(r.headers.get("retry-after")).not.toBeNull();
    seguro(r);
  });

  it("otra dirección tiene su propio contador", async () => {
    const { pedir } = escenario({ limite: 1, ahora: () => 0 });

    await pedir(`/descargas/${CODIGO}`, { "x-forwarded-for": "203.0.113.7" });
    const otra = await pedir(`/descargas/${CODIGO}`, { "x-forwarded-for": "203.0.113.8" });

    expect(otra.status).toBe(302);
  });

  it("solo existen las rutas GET: un POST no entrega nada", async () => {
    const { pedir } = escenario();

    const r = await pedir(`/descargas/${CODIGO}`, {}, "POST");

    expect(r.status).not.toBe(200);
    expect(r.status).not.toBe(302);
    expect(r.headers.get("content-disposition")).toBeNull();
  });
});
