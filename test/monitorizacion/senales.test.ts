// Parte 9, B1 (S2.6: «Monitorización: comprobación de salud, alertas ante picos de errores 5xx, de respuestas
// 429 y de fallos de autenticación»; S3.5: «sin registrar datos sensibles»). Lógica pura del vigilante
// (docs/monitorizacion.md, sección 4, cambio 4): recibe líneas de registro y devuelve solo recuentos.
// Todas las líneas de ejemplo son sintéticas.
import { describe, expect, it } from "vitest";
import {
  CABECERA_CSV,
  caidosDeUltimaFila,
  contarSenales,
  estadoContenedor,
  evaluar,
  filaCsv,
  leerOpciones,
  leerUmbrales,
  mensajeAviso,
  type Recuentos,
  UMBRALES_INICIALES,
} from "../../scripts/monitorizacion/senales.ts";

// Formato del registrador de peticiones de mcp-use 2.12.3 (formatRequestLogLine en dist/index-node.js):
// «MÉTODO [SUJETO] RUTA ESTADO [client=…] Nms [sufijo]». En /mcp, MÉTODO es el método JSON-RPC.
const SALUD = "GET /mcp 401 0ms";
const LLAMADA_401 = "tools/call listar_tareas /mcp 401 client=unknown 1ms ERROR (HTTP 401)";
const POST_401 = "POST /mcp 401 0ms";
const LLAMADA_429 = "tools/call crear_tarea /mcp 429 client=unknown 2ms ERROR (HTTP 429)";
const LLAMADA_500 = "tools/call listar_tareas /mcp 500 client=unknown 3ms ERROR boom";
const RAIZ_502 = "GET / 502 1ms";
const interno = (entrada: Record<string, string>) =>
  JSON.stringify({ fecha: "2026-11-25T10:00:00.000Z", ...entrada });
const LOGIN_ERROR =
  '2026-11-25 10:00:00,000 WARN  [org.keycloak.events] (executor-thread-1) type="LOGIN_ERROR", ' +
  'realmId="r", clientId="mcp-app", userId="u", ipAddress="203.0.113.7", ' +
  'error="invalid_user_credentials", username="pepe"';

describe("B1: recuento de señales", () => {
  it("cuenta las llamadas a /mcp con 401 y no el GET /mcp 401 del healthcheck", () => {
    const r = contarSenales([SALUD, SALUD, LLAMADA_401, POST_401], []);

    expect(r.autenticacion401).toBe(2);
  });

  it("cuenta 429, 5xx de cualquier ruta y los eventos internos de error", () => {
    const r = contarSenales(
      [
        LLAMADA_429,
        LLAMADA_500,
        RAIZ_502,
        interno({ evento: "error_interno", correlacion: "c" }),
        interno({ evento: "error_pool_base_de_datos", rol: "app" }),
        interno({ evento: "auditoria_fallida" }),
      ],
      [],
    );

    expect(r.respuestas429).toBe(1);
    expect(r.http5xx).toBe(2);
    expect(r.interno).toBe(3);
  });

  it("cuenta token_rechazado y limite_superado, y aparte el límite diario de escrituras", () => {
    const r = contarSenales(
      [
        interno({ evento: "token_rechazado", codigo: "invalid_token" }),
        interno({ evento: "limite_superado", nivel: "aviso", limite: "persona" }),
        interno({ evento: "limite_superado", nivel: "aviso", limite: "escrituras_dia" }),
      ],
      [],
    );

    expect(r.tokenRechazado).toBe(1);
    expect(r.limiteSuperado).toBe(2);
    expect(r.limiteEscriturasDia).toBe(1);
  });

  it("cuenta las líneas LOGIN_ERROR de Keycloak solo en el registro de Keycloak", () => {
    const r = contarSenales([LOGIN_ERROR], [LOGIN_ERROR, LOGIN_ERROR, "INFO arranque"]);

    expect(r.loginError).toBe(2);
  });

  it("ignora líneas sin señal y quita los códigos de color ANSI antes de contar", () => {
    const coloreada =
      "\u001b[36mtools/call\u001b[39m listar_tareas /mcp \u001b[31m401\u001b[39m 1ms";
    const r = contarSenales(["mcp-use server running", "GET / 404 1ms", coloreada], []);

    expect(r).toEqual({
      http5xx: 0,
      interno: 0,
      respuestas429: 0,
      limiteSuperado: 0,
      limiteEscriturasDia: 0,
      autenticacion401: 1,
      tokenRechazado: 0,
      loginError: 0,
    });
  });

  // El sujeto y el cliente de una línea los elige quien llama (texto no fiable): una línea cuenta como
  // mucho una vez, y un JSON con texto detrás no es un evento interno.
  it("una línea cuenta una sola vez y un JSON incrustado en el sujeto no es un evento", () => {
    const trampa = `tools/call ${interno({ evento: "error_interno" })} /mcp 401 1ms`;
    const r = contarSenales([trampa], []);

    expect(r.interno).toBe(0);
    expect(r.autenticacion401).toBe(1);
  });
});

const CERO: Recuentos = {
  http5xx: 0,
  interno: 0,
  respuestas429: 0,
  limiteSuperado: 0,
  limiteEscriturasDia: 0,
  autenticacion401: 0,
  tokenRechazado: 0,
  loginError: 0,
};
const tranquilo = { recuentos: CERO, sondaEstado: 401, caidosAhora: [], caidosAntes: [] };

describe("B1: salud de los contenedores", () => {
  // Salida de `docker inspect --format` (estado y salud), nunca el JSON completo, que lleva el entorno.
  it.each([
    ["running healthy", "ok"],
    ["running none", "ok"],
    ["running unhealthy", "caido"],
    ["running starting", "caido"],
    ["exited none", "caido"],
    ["restarting healthy", "caido"],
    [undefined, "caido"],
  ] as const)("«%s» es %s", (salida, esperado) => {
    expect(estadoContenedor(salida)).toBe(esperado);
  });
});

describe("B1: umbrales de la sección 2.2", () => {
  it("los umbrales iniciales son los de la propuesta", () => {
    expect(UMBRALES_INICIALES).toEqual({
      errores5xx: 1,
      respuestas429: 5,
      escriturasDia: 1,
      autenticacion: 10,
      loginError: 5,
    });
  });

  it("sin señales no hay alertas", () => {
    expect(evaluar(tranquilo, UMBRALES_INICIALES)).toEqual([]);
  });

  it("servicio caído solo en la segunda evaluación seguida", () => {
    const primera = { ...tranquilo, caidosAhora: ["keycloak"], caidosAntes: [] };
    const segunda = { ...tranquilo, caidosAhora: ["keycloak", "sonda"], caidosAntes: ["keycloak"] };

    expect(evaluar(primera, UMBRALES_INICIALES)).toEqual([]);
    expect(evaluar(segunda, UMBRALES_INICIALES)).toEqual(["Servicio caído: keycloak"]);
  });

  it("5xx suma estados 5xx, eventos internos y una sonda con 5xx, y dispara en 1", () => {
    const sondaMal = { ...tranquilo, sondaEstado: 502 };
    const interno = { ...tranquilo, recuentos: { ...CERO, interno: 1, http5xx: 1 } };

    expect(evaluar(sondaMal, UMBRALES_INICIALES)).toEqual(["5xx: 1"]);
    expect(evaluar(interno, UMBRALES_INICIALES)).toEqual(["5xx: 2"]);
  });

  // Cada 429 deja una línea del registrador y un evento limite_superado: se toma el mayor, no la suma.
  it("429 dispara en 5 y no en 4, sin contar dos veces la misma respuesta", () => {
    const cuatro = { ...CERO, respuestas429: 4, limiteSuperado: 4 };
    const cinco = { ...CERO, respuestas429: 4, limiteSuperado: 5 };

    expect(evaluar({ ...tranquilo, recuentos: cuatro }, UMBRALES_INICIALES)).toEqual([]);
    expect(evaluar({ ...tranquilo, recuentos: cinco }, UMBRALES_INICIALES)).toEqual(["429: 5"]);
  });

  it("el límite diario de escrituras avisa a la primera", () => {
    const recuentos = { ...CERO, respuestas429: 1, limiteSuperado: 1, limiteEscriturasDia: 1 };

    expect(evaluar({ ...tranquilo, recuentos }, UMBRALES_INICIALES)).toEqual([
      "429 de escrituras diarias: 1",
    ]);
  });

  it("autenticación suma 401 y token_rechazado, y dispara en 10 y no en 9", () => {
    const nueve = { ...CERO, autenticacion401: 6, tokenRechazado: 3 };
    const diez = { ...CERO, autenticacion401: 6, tokenRechazado: 4 };

    expect(evaluar({ ...tranquilo, recuentos: nueve }, UMBRALES_INICIALES)).toEqual([]);
    expect(evaluar({ ...tranquilo, recuentos: diez }, UMBRALES_INICIALES)).toEqual([
      "Autenticación: 10",
    ]);
  });

  it("inicios de sesión fallidos dispara en 5 y no en 4", () => {
    const cuatro = { ...CERO, loginError: 4 };
    const cinco = { ...CERO, loginError: 5 };

    expect(evaluar({ ...tranquilo, recuentos: cuatro }, UMBRALES_INICIALES)).toEqual([]);
    expect(evaluar({ ...tranquilo, recuentos: cinco }, UMBRALES_INICIALES)).toEqual([
      "Inicios de sesión fallidos: 5",
    ]);
  });

  it("los umbrales se pueden cambiar sin tocar el código", () => {
    const recuentos = { ...CERO, loginError: 1 };

    expect(evaluar({ ...tranquilo, recuentos }, { ...UMBRALES_INICIALES, loginError: 1 })).toEqual([
      "Inicios de sesión fallidos: 1",
    ]);
  });
});

describe("B1: fila del CSV y estado anterior", () => {
  it("la fila lleva fecha, proyecto, recuentos, sonda, caídos y número de alertas", () => {
    const fila = filaCsv({
      fecha: "2026-11-25T10:00:00.000Z",
      proyecto: "mcp-app-pruebas",
      recuentos: { ...CERO, http5xx: 1, loginError: 2 },
      sondaEstado: 401,
      caidos: ["keycloak", "sonda"],
      alertas: 1,
    });

    expect(CABECERA_CSV).toBe(
      "fecha,proyecto,http_5xx,interno,respuestas_429,limite_superado,limite_escrituras_dia," +
        "autenticacion_401,token_rechazado,login_error,sonda_estado,caidos,alertas",
    );
    expect(fila).toBe(
      "2026-11-25T10:00:00.000Z,mcp-app-pruebas,1,0,0,0,0,0,0,2,401,keycloak|sonda,1",
    );
  });

  it("lee los caídos de la última fila y solo admite nombres conocidos", () => {
    const csv = [
      CABECERA_CSV,
      "2026-11-25T10:00:00.000Z,mcp-app-pruebas,0,0,0,0,0,0,0,0,401,,0",
      "2026-11-25T10:05:00.000Z,mcp-app-pruebas,0,0,0,0,0,0,0,0,0,app|sonda|otro,0",
      "",
    ].join("\n");

    expect(caidosDeUltimaFila(csv)).toEqual(["app", "sonda"]);
    expect(caidosDeUltimaFila("")).toEqual([]);
    expect(caidosDeUltimaFila(CABECERA_CSV)).toEqual([]);
  });

  it("el aviso nombra el proyecto y las alertas, nada más", () => {
    expect(mensajeAviso("mcp-app-pruebas", ["5xx: 1", "429: 5"])).toBe(
      "mcp-app-pruebas: 5xx: 1; 429: 5",
    );
  });
});

// S3.5 y sección 2.3: con un token, un nombre de usuario, una IP, un userId y un subject sintéticos en las
// líneas de entrada, ni los recuentos, ni las alertas, ni el aviso, ni la fila del CSV los contienen.
describe("B1: el vigilante nunca copia datos de las líneas", () => {
  // Token falso construido en tiempo de ejecución, para no dejar en el código nada con forma de secreto.
  const base64url = (texto: string) => Buffer.from(texto).toString("base64url");
  const TOKEN = [base64url('{"alg":"RS256"}'), base64url("falso"), base64url("firma")].join(".");
  const USUARIO = "usuario-sintetico-77";
  const IP = "203.0.113.77";
  const USER_ID = "0f0e0d0c-sint-etic-0000-userid000077";
  const SUBJECT = "subject-sintetico-77";

  it("solo salen números y nombres de señales", () => {
    const app = [
      `tools/call listar_tareas /mcp 401 client=${USUARIO} 1ms ERROR Bearer ${TOKEN}`,
      interno({ evento: "token_rechazado", codigo: "invalid_token", subject: SUBJECT }),
      interno({ evento: "error_interno", ip: IP }),
      `tools/call ${SUBJECT} /mcp 429 client=unknown 1ms`,
    ];
    const keycloak = Array.from(
      { length: 5 },
      () =>
        `WARN [org.keycloak.events] type="LOGIN_ERROR", userId="${USER_ID}", ` +
        `ipAddress="${IP}", username="${USUARIO}", error="invalid_user_credentials"`,
    );
    const recuentos = contarSenales(app, keycloak);
    const alertas = evaluar(
      { recuentos, sondaEstado: 401, caidosAhora: [], caidosAntes: [] },
      { ...UMBRALES_INICIALES, autenticacion: 1, respuestas429: 1 },
    );
    const salida = [
      JSON.stringify(recuentos),
      ...alertas,
      mensajeAviso("mcp-app-pruebas", alertas),
      filaCsv({
        fecha: "2026-11-25T10:00:00.000Z",
        proyecto: "mcp-app-pruebas",
        recuentos,
        sondaEstado: 401,
        caidos: [],
        alertas: alertas.length,
      }),
    ].join("\n");

    expect(alertas).toHaveLength(4);
    for (const dato of [TOKEN, "eyJ", USUARIO, IP, USER_ID, SUBJECT, "Bearer"]) {
      expect(salida).not.toContain(dato);
    }
  });
});

describe("B1: opciones del vigilante", () => {
  // Sin proyecto por defecto: una prueba nunca puede caer en la producción local sin querer.
  it("exige elegir el proyecto de forma explícita", () => {
    expect(() => leerOpciones([])).toThrow("Falta --proyecto");
    expect(() => leerOpciones(["--proyecto", "otro"])).toThrow("Falta --proyecto");
  });

  it.each(["mcp-app-produccion", "mcp-app-pruebas"])(
    "admite %s con los valores por defecto",
    (p) => {
      expect(leerOpciones(["--proyecto", p])).toEqual({
        proyecto: p,
        ventana: "5m",
        dir: "C:/mcp-app-monitorizacion",
        umbrales: undefined,
        simulacro: false,
      });
    },
  );

  it("lee ventana, carpeta, umbrales y simulacro", () => {
    expect(
      leerOpciones([
        "--proyecto",
        "mcp-app-pruebas",
        "--ventana",
        "10m",
        "--dir",
        "D:/otra",
        "--umbrales",
        "D:/otra/umbrales.json",
        "--simulacro",
      ]),
    ).toEqual({
      proyecto: "mcp-app-pruebas",
      ventana: "10m",
      dir: "D:/otra",
      umbrales: "D:/otra/umbrales.json",
      simulacro: true,
    });
  });

  it("rechaza una ventana mal formada y las opciones desconocidas", () => {
    const base = ["--proyecto", "mcp-app-pruebas"];
    expect(() => leerOpciones([...base, "--ventana", "5m; rm"])).toThrow("--ventana");
    expect(() => leerOpciones([...base, "--otra"])).toThrow("Opción desconocida");
  });

  it("los umbrales de un JSON sustituyen solo los que trae y deben ser enteros positivos", () => {
    expect(leerUmbrales('{"loginError": 3}')).toEqual({ ...UMBRALES_INICIALES, loginError: 3 });
    expect(() => leerUmbrales('{"loginError": 0}')).toThrow("Umbrales no válidos");
    expect(() => leerUmbrales('{"otro": 3}')).toThrow("Umbrales no válidos");
    expect(() => leerUmbrales("no es json")).toThrow("Umbrales no válidos");
  });
});
