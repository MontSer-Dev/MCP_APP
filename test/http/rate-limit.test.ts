// Parte 6, C7 (S2.6): «Abuso: límite de peticiones por minuto -> 429». AM-14 (S8): límite de escrituras por
// persona, más estricto que el general, con tope diario; «el límite por persona devuelve 429 aunque no se
// haya alcanzado el general». Valores por defecto (D-2): 120 peticiones por minuto por cliente, 20
// escrituras por minuto y 200 al día por persona. Aquí se bajan por entorno para probarlos rápido.
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { conToken, entornoOAuthDePrueba } from "../auth/protected-server.ts";
import {
  callModern,
  externalIPv4,
  postOverSocket,
  send,
} from "../characterization/mcp-use/harness.ts";

const DEMASIADAS = {
  jsonrpc: "2.0",
  id: null,
  error: { code: -32000, message: "Demasiadas solicitudes. Inténtalo de nuevo más tarde." },
};

let server: TaskServer | undefined;

async function arrancar(env: Record<string, string>): Promise<TaskServer> {
  vi.stubEnv("HOST", undefined);
  for (const [clave, valor] of Object.entries(env)) vi.stubEnv(clave, valor);
  vi.resetModules();
  entornoOAuthDePrueba();
  const nuevo = (await import("../../index.ts")).default;
  nuevo.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  server = nuevo;
  return nuevo;
}

afterEach(async () => {
  await server?.close();
  server = undefined;
  vi.unstubAllEnvs();
  vi.resetModules();
});

const listar = (s: TaskServer, sub = "sintetico-1") =>
  callModern(
    s,
    "tools/call",
    { name: "listar_tareas", arguments: {} },
    "listar_tareas",
    conToken(undefined, sub),
  );
// Parte 7 (C5): la persona es la del token (su sub); por defecto, la misma en todas las llamadas.
const crear = (s: TaskServer, n: number, sub = "sintetico-1") =>
  callModern(
    s,
    "tools/call",
    {
      name: "crear_tarea",
      arguments: { titulo: `Tarea ${String(n)}`, prioridad: "media", fecha_limite: "2030-01-15" },
    },
    "crear_tarea",
    conToken(undefined, sub),
  );

describe("límite general de peticiones por minuto", () => {
  it("al superarlo responde 429 con un mensaje genérico y Retry-After", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "5" });
    for (let i = 0; i < 5; i += 1) expect((await listar(s)).status).toBe(200);

    const respuesta = await listar(s);

    expect(respuesta.status).toBe(429);
    expect(respuesta.message).toEqual(DEMASIADAS);
    expect(Number(respuesta.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  // Los recursos del widget y del Inspector se piden con GET (decenas por carga en desarrollo): no gastan
  // cupo. El trabajo del servidor (MCP) llega por POST.
  it("las peticiones GET de recursos no gastan cupo", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "2" });
    for (let i = 0; i < 5; i += 1) await send(s, { method: "GET", path: "/favicon.ico" });

    expect((await listar(s)).status).toBe(200);
    expect((await listar(s)).status).toBe(200);
    expect((await listar(s)).status).toBe(429);
  });

  // Avisos A3 (verificador) y R1/R4 (revisión) de la PR B: una página web que manda POST ciegos al
  // servidor local lleva un Origin ajeno; se rechaza antes de contar, así que no puede agotar el cupo.
  it("las peticiones rechazadas por Origin no gastan cupo", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "2" });
    for (let i = 0; i < 5; i += 1) {
      const rechazo = await callModern(
        s,
        "tools/call",
        { name: "listar_tareas", arguments: {} },
        "listar_tareas",
        { origin: "http://localhost:4000", ...conToken() },
      );
      expect(rechazo.status).toBe(403);
    }

    expect((await listar(s)).status).toBe(200);
    expect((await listar(s)).status).toBe(200);
  });

  it("también se aplica escuchando en un socket real", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "3" });
    const { port } = await s.listen(0);
    for (let i = 0; i < 3; i += 1) {
      expect(await postOverSocket("127.0.0.1", port, conToken())).toMatchObject({ status: 200 });
    }

    expect(await postOverSocket("127.0.0.1", port, conToken())).toMatchObject({ status: 429 });
  });

  // mcp-use entrega a la aplicación solo el Request, sin el socket, así que no hay dirección fiable del
  // cliente: el cupo es común a todo el servidor, también desde otra dirección (riesgo residual, L12).
  it("el cupo es común a todo el servidor, también desde otra dirección", async () => {
    const externa = externalIPv4();
    expect(externa).toBeDefined();
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "2", HOST: "0.0.0.0" });
    const { port } = await s.listen(0);
    await postOverSocket("127.0.0.1", port, conToken());
    await postOverSocket("127.0.0.1", port, conToken());

    const desdeOtra = await postOverSocket(externa ?? "", port, {
      host: "localhost",
      ...conToken(),
    });

    expect(desdeOtra).toMatchObject({ status: 429 });
  });
});

// Parte 7, C9 (D-5; L20: «60 por minuto»): cupo por persona para todas las peticiones, menor que el general,
// para que una sola persona no pueda agotar el cupo común. La persona es la del token verificado.
describe("límite de peticiones por persona", () => {
  it("devuelve 429 a una persona aunque no se haya llegado al general, y otra persona sigue", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "100", PERSON_RATE_LIMIT_PER_MINUTE: "2" });
    expect((await listar(s, "sintetico-pepe")).status).toBe(200);
    expect((await listar(s, "sintetico-pepe")).status).toBe(200);

    const tercera = await listar(s, "sintetico-pepe");

    expect(tercera.status).toBe(429);
    expect(tercera.message).toEqual(DEMASIADAS);
    expect(Number(tercera.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await listar(s, "sintetico-luis")).status).toBe(200);
  });

  // Verificador de la PR C, B1: las peticiones que rechaza el cupo por persona no gastan el cupo común.
  // Si lo gastaran, una sola persona por encima de su cupo dejaría sin servicio a las demás.
  it("una persona por encima de su cupo no agota el cupo común", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "4", PERSON_RATE_LIMIT_PER_MINUTE: "2" });
    const estados: number[] = [];
    for (let i = 0; i < 6; i += 1) estados.push((await listar(s, "sintetico-pepe")).status);

    expect(estados).toEqual([200, 200, 429, 429, 429, 429]);
    expect((await listar(s, "sintetico-luis")).status).toBe(200);
  });
});

describe("límite de escrituras por persona", () => {
  it("la persona es la del token: otra persona tiene su propio cupo", async () => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "1" });
    expect((await crear(s, 1, "sintetico-pepe")).status).toBe(200);
    expect((await crear(s, 2, "sintetico-pepe")).status).toBe(429);

    expect((await crear(s, 3, "sintetico-luis")).status).toBe(200);
  });

  it("devuelve 429 aunque no se haya alcanzado el límite general, y las lecturas siguen", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "100", WRITE_LIMIT_PER_MINUTE: "2" });
    expect((await crear(s, 1)).status).toBe(200);
    expect((await crear(s, 2)).status).toBe(200);

    const tercera = await crear(s, 3);

    expect(tercera.status).toBe(429);
    expect(tercera.message).toEqual(DEMASIADAS);
    expect((await listar(s)).status).toBe(200);
  });

  // Parte 11: las dos herramientas de escritura de catálogos y presupuestos cuentan como escrituras.
  it.each([
    "completar_tarea",
    "editar_tarea",
    "borrar_tarea",
    "gestionar_catalogo",
    "gestionar_presupuestos",
    // Parte 12: iniciar y parar son escrituras acotadas (D7) y se limitan como las demás.
    "iniciar_tarea",
    "parar_tarea",
    "corregir_sesion",
    "anular_sesion",
    // Parte 13: el informe y su descarga no escriben datos, pero son operaciones sensibles y costosas.
    "generar_informe",
    "descargar_informe",
  ])("%s también cuenta como escritura", async (herramienta) => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "1" });
    await crear(s, 1);

    const respuesta = await callModern(
      s,
      "tools/call",
      { name: herramienta, arguments: { id: "0000aaaa-bbbb-4ccc-8ddd-ffffffffffff" } },
      herramienta,
      conToken(),
    );

    expect(respuesta.status).toBe(429);
  });

  it("tiene además un tope diario", async () => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "100", WRITE_LIMIT_PER_DAY: "3" });
    for (let i = 1; i <= 3; i += 1) expect((await crear(s, i)).status).toBe(200);

    expect((await crear(s, 4)).status).toBe(429);
  });

  it("una escritura rechazada por el límite no crea nada", async () => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "1" });
    await crear(s, 1);
    await crear(s, 2);

    const lista = await listar(s);
    const resultado = lista.message.result as { structuredContent: { total: number } };

    expect(resultado.structuredContent.total).toBe(1);
  });
});

// Parte 9, B1 (docs/monitorizacion.md, cambio 3; S2.6: «alertas ante picos […] de respuestas 429»): cada
// rechazo escribe en el registro interno un evento `limite_superado` que solo nombra el límite. Nunca la
// persona (ni sub, ni identificador interno, ni alias), el token ni el cuerpo de la petición.
interface Registro {
  readonly entradas: readonly Record<string, unknown>[];
  readonly texto: string;
}

async function conRegistro(accion: () => Promise<void>): Promise<Registro> {
  const escrito: string[] = [];
  const espia = vi.spyOn(process.stderr, "write").mockImplementation((trozo) => {
    escrito.push(String(trozo));
    return true;
  });
  try {
    await accion();
  } finally {
    espia.mockRestore();
  }
  const texto = escrito.join("");
  const entradas = texto
    .split("\n")
    .filter((linea) => linea.includes('"limite_superado"'))
    .map((linea) => JSON.parse(linea) as Record<string, unknown>);
  return { entradas, texto };
}

const evento = (limite: string) => ({
  fecha: expect.any(String) as unknown,
  evento: "limite_superado",
  nivel: "aviso",
  limite,
});

function sinDatosDePersona(texto: string): void {
  for (const prohibido of ["sintetico-pepe", "Bearer", "eyJ", "Tarea ", "TEC-"]) {
    expect(texto).not.toContain(prohibido);
  }
}

describe("B1: evento limite_superado en el registro interno", () => {
  it("límite general: una sola entrada con limite servidor, y el 429 no cambia", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "2" });
    let tercera: Awaited<ReturnType<typeof listar>> | undefined;
    const registro = await conRegistro(async () => {
      await listar(s, "sintetico-pepe");
      await listar(s, "sintetico-pepe");
      tercera = await listar(s, "sintetico-pepe");
    });

    expect(registro.entradas).toEqual([evento("servidor")]);
    sinDatosDePersona(registro.texto);
    expect(tercera?.status).toBe(429);
    expect(tercera?.message).toEqual(DEMASIADAS);
    expect(Number(tercera?.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("límite por persona: una sola entrada con limite persona", async () => {
    const s = await arrancar({ RATE_LIMIT_PER_MINUTE: "100", PERSON_RATE_LIMIT_PER_MINUTE: "1" });
    const registro = await conRegistro(async () => {
      await listar(s, "sintetico-pepe");
      expect((await listar(s, "sintetico-pepe")).status).toBe(429);
    });

    expect(registro.entradas).toEqual([evento("persona")]);
    sinDatosDePersona(registro.texto);
  });

  it("escrituras por minuto: una sola entrada con limite escrituras_minuto", async () => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "1" });
    const registro = await conRegistro(async () => {
      await crear(s, 1, "sintetico-pepe");
      expect((await crear(s, 2, "sintetico-pepe")).status).toBe(429);
    });

    expect(registro.entradas).toEqual([evento("escrituras_minuto")]);
    sinDatosDePersona(registro.texto);
  });

  it("escrituras al día: una sola entrada con limite escrituras_dia", async () => {
    const s = await arrancar({ WRITE_LIMIT_PER_MINUTE: "100", WRITE_LIMIT_PER_DAY: "1" });
    const registro = await conRegistro(async () => {
      await crear(s, 1, "sintetico-pepe");
      expect((await crear(s, 2, "sintetico-pepe")).status).toBe(429);
    });

    expect(registro.entradas).toEqual([evento("escrituras_dia")]);
    sinDatosDePersona(registro.texto);
  });

  it("por debajo de los límites no escribe nada", async () => {
    const s = await arrancar({
      RATE_LIMIT_PER_MINUTE: "3",
      PERSON_RATE_LIMIT_PER_MINUTE: "3",
      WRITE_LIMIT_PER_MINUTE: "1",
      WRITE_LIMIT_PER_DAY: "1",
    });
    const registro = await conRegistro(async () => {
      expect((await crear(s, 1, "sintetico-pepe")).status).toBe(200);
      expect((await listar(s, "sintetico-pepe")).status).toBe(200);
    });

    expect(registro.entradas).toEqual([]);
  });
});
