// Parte 4 (C6) y Parte 7 (C5): montaje del servidor real en index.ts. La identidad sale SOLO del token
// verificado (S3.5: «La identidad sale del campo sub del token»), traducida al identificador interno; nunca
// de los argumentos (los contratos Zod son estrictos y rechazan campos extra). El emisor es el de prueba.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../src/mcp/tool-scopes.ts";
import { conToken, entornoOAuthDePrueba } from "./auth/protected-server.ts";
import { callModern } from "./characterization/mcp-use/harness.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function arrancar(env: Record<string, string | undefined> = {}): Promise<TaskServer> {
  entornoOAuthDePrueba();
  for (const [clave, valor] of Object.entries(env)) vi.stubEnv(clave, valor);
  vi.resetModules();
  const modulo = await import("../index.ts");
  modulo.default.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
  return modulo.default;
}

interface Resultado {
  result?: { content: { text: string }[]; isError?: boolean; structuredContent?: unknown };
}

async function llamar(
  servidor: TaskServer,
  name: string,
  args: Record<string, unknown>,
  sub: string,
  roles?: readonly string[],
): Promise<Resultado> {
  const { message } = await callModern(
    servidor,
    "tools/call",
    { name, arguments: args },
    name,
    conToken(undefined, sub, roles),
  );
  return message;
}

const listar = (servidor: TaskServer, sub: string) => llamar(servidor, "listar_tareas", {}, sub);
const primeraLinea = (resultado: Resultado) => resultado.result?.content[0]?.text.split(/\r?\n/)[0];

describe("C5: la identidad sale del sub del token", () => {
  it("una persona nueva empieza sin tareas", async () => {
    const message = await listar(await arrancar(), "sintetico-pepe");

    expect(message.result?.isError).toBeUndefined();
    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });

  it("lo que crea una persona lo ve ella en otra llamada, y no otra persona", async () => {
    const servidor = await arrancar();
    await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Revisar ejemplo", prioridad: "media", fecha_limite: "2030-01-15" },
      "sintetico-pepe",
    );

    expect(primeraLinea(await listar(servidor, "sintetico-pepe"))).toBe("Tienes 1 tarea.");
    expect(primeraLinea(await listar(servidor, "sintetico-luis"))).toBe("Tienes 0 tareas.");
  });

  it("un argumento con otro propietario se rechaza (contrato estricto) y no crea nada", async () => {
    const servidor = await arrancar();

    const message = await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Intento", propietario: "sintetico-luis" },
      "sintetico-pepe",
    );

    expect(message.result?.isError).toBe(true);
    expect(primeraLinea(await listar(servidor, "sintetico-luis"))).toBe("Tienes 0 tareas.");
    expect(primeraLinea(await listar(servidor, "sintetico-pepe"))).toBe("Tienes 0 tareas.");
  });

  it("no hace falta ninguna variable de identidad local: LOCAL_OWNER_ID ya no se usa", async () => {
    const message = await listar(
      await arrancar({ LOCAL_OWNER_ID: "no-es-un-uuid" }),
      "sintetico-pepe",
    );

    expect(message.result?.isError).toBeUndefined();
  });
});

// Prueba 7 del plan: los datos ficticios solo se cargan si se piden expresamente con LOCAL_DEMO_DATA=true.
// Parte 7: se cargan para cada identidad nueva, porque ya no hay un único propietario local.
describe("datos ficticios", () => {
  it("con LOCAL_DEMO_DATA=true cada persona nueva empieza con las tareas de ejemplo", async () => {
    const servidor = await arrancar({ LOCAL_DEMO_DATA: "true" });

    expect(primeraLinea(await listar(servidor, "sintetico-pepe"))).toBe("Tienes 7 tareas.");
    expect(primeraLinea(await listar(servidor, "sintetico-luis"))).toBe("Tienes 7 tareas.");
  });

  it("con cualquier otro valor arranca sin tareas", async () => {
    const message = await listar(await arrancar({ LOCAL_DEMO_DATA: "1" }), "sintetico-pepe");

    expect(message.result?.content[0]?.text).toBe("Tienes 0 tareas.");
  });
});

// Parte 8, A3 (L3): PERSISTENCE es obligatoria; los datos de ejemplo solo existen con la memoria, para no
// sembrar tareas ficticias en una base real ni ignorar la opción en silencio. Valores sintéticos.
describe("A3: dónde guarda los datos el servidor", () => {
  const POSTGRES = {
    PERSISTENCE: "postgres",
    DB_HOST: "db",
    DB_PORT: "5432",
    DB_NAME: "mcp_app_test",
    APP_DB_USER: "test_app",
    APP_DB_PASSWORD: "clave-sintetica",
    IDENTITY_DB_USER: "test_identity",
    IDENTITY_DB_PASSWORD: "clave-sintetica",
  };

  it("sin PERSISTENCE no arranca", async () => {
    await expect(arrancar({ PERSISTENCE: undefined })).rejects.toThrow(
      "El servidor no está configurado: PERSISTENCE.",
    );
  });

  it("con PostgreSQL no admite los datos de ejemplo", async () => {
    await expect(arrancar({ ...POSTGRES, LOCAL_DEMO_DATA: "true" })).rejects.toThrow(
      "El servidor no está configurado: LOCAL_DEMO_DATA.",
    );
  });
});

// Parte 9, B1 (docs/monitorizacion.md, cambio 2; CLAUDE.md: «Configuración de seguridad siempre explícita»):
// el registrador de peticiones de mcp-use se declara activo y en `info`, aunque coincida con el valor por
// defecto. mcp-use no expone la configuración, así que se observa lo que index.ts pasa al constructor.
describe("B1: registro de peticiones explícito", () => {
  it("el servidor declara logging activo con nivel info", async () => {
    const configuraciones: unknown[] = [];
    vi.doMock("mcp-use", async (importOriginal) => {
      const real = await importOriginal<typeof import("mcp-use")>();
      class ServidorEspiado<TUser> extends real.MCPServer<TUser> {
        constructor(config: ConstructorParameters<typeof real.MCPServer<TUser>>[0]) {
          configuraciones.push(config);
          super(config);
        }
      }
      return { ...real, MCPServer: ServidorEspiado };
    });
    try {
      await arrancar();
    } finally {
      vi.doUnmock("mcp-use");
    }

    expect(configuraciones).toHaveLength(1);
    expect(configuraciones[0]).toMatchObject({ logging: { enabled: true, level: "info" } });
  });
});

// Parte 8, C2 (L17): en producción, index.ts aplica la validación de producción al arrancar.
describe("C2: el servidor en producción", () => {
  it("con NODE_ENV=production y memoria no arranca", async () => {
    await expect(arrancar({ NODE_ENV: "production" })).rejects.toThrow(
      "El servidor no está configurado: PERSISTENCE.",
    );
  });
});

// Parte 10, T7 (S2, S4, S8.8): el rol sale del token verificado y llega hasta la función de autorización.
// Solo el técnico escribe tareas; un token sin rol, o con más de uno, no llega a nada. Con el servidor real.
describe("Parte 10: el rol del token decide, y solo el técnico escribe", () => {
  const codigo = (resultado: Resultado) =>
    (resultado.result?.structuredContent as { codigo?: string } | undefined)?.codigo;

  it.each(["responsable", "administracion", "direccion"])(
    "un token con el rol %s no crea tareas (no_autorizado) y no cambia nada",
    async (rol) => {
      const servidor = await arrancar();

      const resultado = await llamar(
        servidor,
        "crear_tarea",
        { titulo: "Intrusa", prioridad: "media", fecha_limite: "2030-01-15" },
        "sintetico-ana",
        [rol],
      );

      expect(resultado.result?.isError).toBe(true);
      expect(codigo(resultado)).toBe("no_autorizado");
      expect(primeraLinea(await listar(servidor, "sintetico-ana"))).toBe("Tienes 0 tareas.");
    },
  );

  it.each([
    ["sin ningún rol", []],
    ["con un rol que no es de la aplicación", ["offline_access"]],
    ["con más de un rol de la aplicación", ["tecnico", "administracion"]],
  ])("un token %s no escribe ni lee nada (no_autorizado)", async (_caso, roles) => {
    const servidor = await arrancar();

    const crear = await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Intrusa", prioridad: "media", fecha_limite: "2030-01-15" },
      "sintetico-ana",
      roles,
    );
    const leer = await llamar(servidor, "listar_tareas", {}, "sintetico-ana", roles);

    expect(codigo(crear)).toBe("no_autorizado");
    expect(codigo(leer)).toBe("no_autorizado");
    expect(primeraLinea(await listar(servidor, "sintetico-ana"))).toBe("Tienes 0 tareas.");
  });

  it("un rol en los argumentos no sirve: el contrato estricto lo rechaza y manda el del token", async () => {
    const servidor = await arrancar();

    const resultado = await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Intento", rol: "tecnico" },
      "sintetico-ana",
      ["direccion"],
    );

    expect(resultado.result?.isError).toBe(true);
    expect(primeraLinea(await listar(servidor, "sintetico-ana"))).toBe("Tienes 0 tareas.");
  });

  it("el técnico con el mes abierto sí crea y lo ve", async () => {
    const servidor = await arrancar();

    await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Propia", prioridad: "media", fecha_limite: "2030-01-15" },
      "sintetico-ana",
      ["tecnico"],
    );

    expect(primeraLinea(await listar(servidor, "sintetico-ana"))).toBe("Tienes 1 tarea.");
  });
});

// Parte 11, T7 (S2, S3 prueba 5, S4): las cuatro herramientas de catálogos y presupuestos con el servidor real.
// El rol sale del token verificado; solo Administración gestiona presupuestos, cualquier rol conocido gestiona
// catálogos y un token sin rol no puede nada. «Solo App» es una promesa del host: el servidor autoriza igual.
describe("Parte 11: catálogos y presupuestos con el servidor real", () => {
  const codigo = (resultado: Resultado) =>
    (resultado.result?.structuredContent as { codigo?: string } | undefined)?.codigo;
  interface SalidaDeCatalogo {
    status?: string;
    total?: number;
    entidad?: { id: string };
    cliente?: { nombre: string };
    presupuestos?: { numero: string; cliente_id: string; estado: string }[];
  }
  const salida = (resultado: Resultado) =>
    resultado.result?.structuredContent as SalidaDeCatalogo | undefined;

  const crearCliente = (servidor: TaskServer, rol: string, nombre: string) =>
    llamar(
      servidor,
      "gestionar_catalogo",
      { operacion: "crear", entidad: "cliente", nombre },
      "sintetico-ana",
      [rol],
    );

  it.each(["tecnico", "responsable", "administracion", "direccion"])(
    "el rol %s crea un cliente y lo encuentra con una búsqueda sin acentos ni mayúsculas",
    async (rol) => {
      const servidor = await arrancar();

      const creado = await crearCliente(servidor, rol, "Construcciones Ñandú");
      const buscado = await llamar(
        servidor,
        "buscar_clientes",
        { consulta: "NANDU" },
        "sintetico-luis",
        ["tecnico"],
      );

      expect(salida(creado)?.status).toBe("guardado");
      expect(salida(buscado)).toMatchObject({
        status: "una",
        cliente: { nombre: "Construcciones Ñandú" },
      });
    },
  );

  it("borrar un presupuesto exige el permiso de un solo uso, con el servidor real", async () => {
    const servidor = await arrancar();
    const creado = await crearCliente(servidor, "tecnico", "Taller Norte");
    const cliente = salida(creado)?.entidad?.id ?? "";
    const admin = (args: Record<string, unknown>) =>
      llamar(servidor, "gestionar_presupuestos", args, "sintetico-luis", ["administracion"]);
    const nuevo = await admin({ operacion: "crear", numero: "PRE-2026-0417", cliente_id: cliente });
    const id = (nuevo.result?.structuredContent as { presupuesto: { id: string } }).presupuesto.id;

    const paso1 = await admin({ operacion: "borrar", id });
    const confirmacion = (paso1.result?.structuredContent as { confirmacion?: string })
      .confirmacion;
    const tecnico = await llamar(
      servidor,
      "gestionar_presupuestos",
      { operacion: "borrar", id },
      "sintetico-ana",
      ["tecnico"],
    );
    const paso2 = await admin({ operacion: "borrar", id, confirmacion });
    const repetido = await admin({ operacion: "borrar", id, confirmacion });

    expect(salida(paso1)?.status).toBe("confirmacion_requerida");
    expect(codigo(tecnico)).toBe("no_autorizado");
    expect(salida(paso2)?.status).toBe("borrado");
    expect(codigo(repetido)).toBe("confirmacion_requerida");
  });

  it("un token sin rol no puede nada de catálogos ni de presupuestos (no_autorizado)", async () => {
    const servidor = await arrancar();
    const id = "6b3f1d94-2a07-4c58-8e1b-d4c9a0f57e32";
    const intentos: [string, Record<string, unknown>][] = [
      ["buscar_clientes", { consulta: "taller" }],
      ["listar_presupuestos", { cliente_id: id }],
      ["gestionar_catalogo", { operacion: "crear", entidad: "cliente", nombre: "Nuevo" }],
      ["gestionar_presupuestos", { operacion: "borrar", id }],
    ];

    for (const [nombre, args] of intentos) {
      const resultado = await llamar(servidor, nombre, args, "sintetico-ana", []);
      expect(resultado.result?.isError).toBe(true);
      expect(codigo(resultado)).toBe("no_autorizado");
    }
  });

  it("solo Administración gestiona presupuestos; los demás ven la lista básica", async () => {
    const servidor = await arrancar();
    const creado = await crearCliente(servidor, "tecnico", "Taller Norte");
    const cliente = salida(creado)?.entidad?.id ?? "";
    const nuevo = { operacion: "crear", numero: "PRE-2026-0417", cliente_id: cliente };

    for (const rol of ["tecnico", "responsable", "direccion"]) {
      const intento = await llamar(servidor, "gestionar_presupuestos", nuevo, "sintetico-ana", [
        rol,
      ]);
      expect(codigo(intento)).toBe("no_autorizado");
    }
    const vacia = await llamar(
      servidor,
      "listar_presupuestos",
      { cliente_id: cliente },
      "sintetico-ana",
      ["tecnico"],
    );
    const admin = await llamar(servidor, "gestionar_presupuestos", nuevo, "sintetico-luis", [
      "administracion",
    ]);
    const vista = await llamar(
      servidor,
      "listar_presupuestos",
      { cliente_id: cliente },
      "sintetico-ana",
      ["tecnico"],
    );

    expect(salida(vacia)?.total).toBe(0);
    expect(salida(admin)?.status).toBe("guardado");
    expect(salida(vista)).toMatchObject({
      total: 1,
      presupuestos: [{ numero: "PRE-2026-0417", cliente_id: cliente, estado: "abierto" }],
    });
  });

  it("las herramientas de escritura son solo App y las de lectura están a la vista del modelo", async () => {
    const servidor = await arrancar();

    const { message } = await callModern(servidor, "tools/list", {}, undefined, conToken());

    const herramientas = (
      message as {
        result?: { tools?: { name: string; _meta?: { ui?: { visibility?: string[] } } }[] };
      }
    ).result?.tools;
    const visibilidad = (nombre: string) =>
      herramientas?.find((h) => h.name === nombre)?._meta?.ui?.visibility;
    expect(visibilidad("gestionar_catalogo")).toEqual(["app"]);
    expect(visibilidad("gestionar_presupuestos")).toEqual(["app"]);
    expect(visibilidad("buscar_clientes")).toBeUndefined();
    expect(visibilidad("listar_presupuestos")).toBeUndefined();
  });

  it("con solo tareas:leer se busca, pero no se escribe (ámbito insuficiente) y nada cambia", async () => {
    const servidor = await arrancar();
    const soloLeer = conToken("tareas:leer", "sintetico-ana", ["administracion"]);
    const llamarConScope = (name: string, args: Record<string, unknown>) =>
      callModern(servidor, "tools/call", { name, arguments: args }, name, soloLeer);

    const buscar = await llamarConScope("buscar_clientes", { consulta: "taller" });
    const escribir = await llamarConScope("gestionar_catalogo", {
      operacion: "crear",
      entidad: "cliente",
      nombre: "Intruso",
    });
    const presupuestos = await llamarConScope("gestionar_presupuestos", {
      operacion: "desactivar",
      id: "6b3f1d94-2a07-4c58-8e1b-d4c9a0f57e32",
    });

    expect(buscar.status).toBe(200);
    expect(buscar.message).toMatchObject({ result: { structuredContent: { status: "ninguna" } } });
    expect(JSON.stringify(escribir.message)).toContain("insufficient_scope");
    expect(JSON.stringify(presupuestos.message)).toContain("insufficient_scope");
    const nadie = await llamar(
      servidor,
      "buscar_clientes",
      { consulta: "intruso" },
      "sintetico-ana",
      ["tecnico"],
    );
    expect(salida(nadie)?.status).toBe("ninguna");
  });

  it("la identidad y el rol de los argumentos no sirven: el contrato estricto los rechaza", async () => {
    const servidor = await arrancar();

    const resultado = await llamar(
      servidor,
      "gestionar_presupuestos",
      {
        operacion: "borrar",
        id: "6b3f1d94-2a07-4c58-8e1b-d4c9a0f57e32",
        rol: "administracion",
        tecnico_id: "TEC-0001",
      },
      "sintetico-ana",
      ["tecnico"],
    );

    expect(resultado.result?.isError).toBe(true);
  });
});

// Cierre de la Parte 13: el servidor real pasa el puerto de sesiones al servicio de tareas, así que completar una
// tarea sin empezar (o en marcha) se rechaza por la herramienta, y se acepta una vez empezada y parada.
describe("completar exige haber empezado la tarea (servidor real)", () => {
  it("sin empezar no se completa; en marcha tampoco; empezada y parada, sí", async () => {
    const servidor = await arrancar();
    const creada = await llamar(
      servidor,
      "crear_tarea",
      { titulo: "Revisar ejemplo", prioridad: "media", fecha_limite: "2030-01-15" },
      "sintetico-pepe",
    );
    const { tarea } = creada.result?.structuredContent as { tarea: { id: string } };

    const sinEmpezar = await llamar(
      servidor,
      "completar_tarea",
      { id: tarea.id, estado: "completada" },
      "sintetico-pepe",
    );
    expect(sinEmpezar.result?.isError).toBe(true);
    expect(sinEmpezar.result?.content[0]?.text).toContain("Empieza la tarea antes de completarla.");

    await llamar(servidor, "iniciar_tarea", { tarea_id: tarea.id }, "sintetico-pepe");
    const enMarcha = await llamar(
      servidor,
      "completar_tarea",
      { id: tarea.id, estado: "completada" },
      "sintetico-pepe",
    );
    expect(enMarcha.result?.isError).toBe(true);
    expect(enMarcha.result?.content[0]?.text).toContain(
      "Para el cronómetro antes de completar la tarea.",
    );

    await llamar(servidor, "parar_tarea", { tarea_id: tarea.id }, "sintetico-pepe");
    const completada = await llamar(
      servidor,
      "completar_tarea",
      { id: tarea.id, estado: "completada" },
      "sintetico-pepe",
    );
    expect(completada.result?.isError).toBeUndefined();
  });
});
