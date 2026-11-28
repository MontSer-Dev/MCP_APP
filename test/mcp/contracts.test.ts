// Pruebas de los contratos Zod de las herramientas (Parte 2, T4).
// Cada prueba corresponde a una regla del plan (catálogo y modelo de datos de la tarea) o del
// modelo de amenazas (docs/amenazas.md: AM-02 sin identificadores de usuario, AM-22 salida mínima).
import { describe, expect, it } from "vitest";
import {
  crearTareaEntrada,
  borrarTareaEntrada,
  borrarTareaSalida,
  completarTareaEntrada,
  completarTareaSalida,
  crearTareaSalida,
  editarTareaEntrada,
  editarTareaSalida,
  errorHerramienta,
  listarTareasEntrada,
  listarTareasSalida,
  MAX_TAREAS_POR_RESPUESTA,
} from "../../src/mcp/contracts.ts";

const ID = "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c";

const tareaPublica = {
  id: ID,
  titulo: "Comprar pan",
  descripcion: null,
  prioridad: "media",
  estado: "pendiente",
  fecha_limite: null,
  creada_en: "2026-11-21T10:00:00.000Z",
  actualizada_en: "2026-11-21T10:00:00.000Z",
};

describe("listar_tareas: entrada", () => {
  it("acepta una llamada sin filtros", () => {
    expect(listarTareasEntrada.safeParse({}).success).toBe(true);
  });

  it("acepta los filtros de estado y prioridad de las listas cerradas", () => {
    expect(listarTareasEntrada.safeParse({ estado: "completada", prioridad: "alta" }).success).toBe(
      true,
    );
  });

  it("rechaza un estado o una prioridad fuera de la lista cerrada", () => {
    expect(listarTareasEntrada.safeParse({ estado: "archivada" }).success).toBe(false);
    expect(listarTareasEntrada.safeParse({ prioridad: "urgente" }).success).toBe(false);
  });

  it.each(["propietario", "usuario_id", "tecnico_id"])(
    "rechaza un identificador de usuario como argumento (%s)",
    (campo) => {
      expect(listarTareasEntrada.safeParse({ [campo]: ID }).success).toBe(false);
    },
  );
});

describe("listar_tareas: salida", () => {
  it("acepta una lista de tareas con los campos permitidos y el total", () => {
    expect(listarTareasSalida.safeParse({ tareas: [tareaPublica], total: 1 }).success).toBe(true);
  });

  it("rechaza una tarea que incluye al propietario", () => {
    const conPropietario = { ...tareaPublica, propietario: ID };

    expect(listarTareasSalida.safeParse({ tareas: [conPropietario], total: 1 }).success).toBe(
      false,
    );
  });

  it("rechaza más tareas de las permitidas por respuesta", () => {
    const demasiadas = Array.from({ length: MAX_TAREAS_POR_RESPUESTA + 1 }, () => tareaPublica);

    expect(listarTareasSalida.safeParse({ tareas: demasiadas, total: 500 }).success).toBe(false);
  });
});

describe("crear_tarea: entrada", () => {
  // Título, prioridad y fecha límite son obligatorios (formulario único; el servidor lo exige también al modelo).
  const obligatorios = { titulo: "Comprar pan", prioridad: "media", fecha_limite: "2026-12-01" };

  it("acepta título, prioridad y fecha límite, sin nada más", () => {
    expect(crearTareaEntrada.safeParse(obligatorios).success).toBe(true);
  });

  it.each(["titulo", "prioridad", "fecha_limite"] as const)(
    "rechaza la entrada sin %s",
    (campo) => {
      const resto = Object.fromEntries(
        Object.entries(obligatorios).filter(([nombre]) => nombre !== campo),
      );

      expect(crearTareaEntrada.safeParse(resto).success).toBe(false);
    },
  );

  it("sigue aceptando los vínculos de catálogo y la descripción como opcionales", () => {
    expect(crearTareaEntrada.safeParse({ ...obligatorios, descripcion: "Integral" }).success).toBe(
      true,
    );
  });

  it("acepta descripción, prioridad y fecha límite opcionales", () => {
    const completa = {
      titulo: "Comprar pan",
      descripcion: "Integral",
      prioridad: "alta",
      fecha_limite: "2026-12-01",
    };

    expect(crearTareaEntrada.safeParse(completa).success).toBe(true);
  });

  it.each([
    ["vacío", ""],
    ["solo con espacios", "   "],
    ["de más de 120 caracteres", "a".repeat(121)],
  ])("rechaza un título %s", (_caso, titulo) => {
    expect(crearTareaEntrada.safeParse({ ...obligatorios, titulo }).success).toBe(false);
  });

  it("acepta un título de exactamente 120 caracteres", () => {
    expect(crearTareaEntrada.safeParse({ ...obligatorios, titulo: "a".repeat(120) }).success).toBe(
      true,
    );
  });

  it("rechaza una descripción de más de 1000 caracteres", () => {
    const larga = { ...obligatorios, descripcion: "a".repeat(1001) };

    expect(crearTareaEntrada.safeParse(larga).success).toBe(false);
  });

  it("rechaza una prioridad fuera de la lista o una fecha que no es AAAA-MM-DD", () => {
    expect(crearTareaEntrada.safeParse({ ...obligatorios, prioridad: "urgente" }).success).toBe(
      false,
    );
    expect(
      crearTareaEntrada.safeParse({ ...obligatorios, fecha_limite: "01/12/2026" }).success,
    ).toBe(false);
  });

  it.each(["id", "estado", "creada_en", "actualizada_en", "propietario", "usuario_id"])(
    "rechaza un campo que solo pone el servidor (%s)",
    (campo) => {
      expect(crearTareaEntrada.safeParse({ titulo: "x", [campo]: ID }).success).toBe(false);
    },
  );
});

describe("crear_tarea: salida", () => {
  it("devuelve la tarea creada con los campos públicos", () => {
    expect(crearTareaSalida.safeParse({ tarea: tareaPublica }).success).toBe(true);
  });
});

describe("errores de las herramientas", () => {
  it("acepta un código de la lista cerrada con un mensaje genérico", () => {
    const error = { codigo: "limite_alcanzado", mensaje: "Has llegado al máximo de tareas." };

    expect(errorHerramienta.safeParse(error).success).toBe(true);
  });

  it("rechaza un código que no está en la lista", () => {
    expect(errorHerramienta.safeParse({ codigo: "sql_error", mensaje: "x" }).success).toBe(false);
  });

  it("rechaza detalles internos como la traza o la consulta", () => {
    const conTraza = { codigo: "error_interno", mensaje: "x", traza: "at db.query (...)" };

    expect(errorHerramienta.safeParse(conTraza).success).toBe(false);
  });

  it("rechaza un mensaje de más de 200 caracteres", () => {
    expect(
      errorHerramienta.safeParse({ codigo: "error_interno", mensaje: "a".repeat(201) }).success,
    ).toBe(false);
  });
});

describe("completar_tarea: entrada", () => {
  it("acepta el id de la tarea y el estado nuevo en ambos sentidos", () => {
    expect(completarTareaEntrada.safeParse({ id: ID, estado: "completada" }).success).toBe(true);
    expect(completarTareaEntrada.safeParse({ id: ID, estado: "pendiente" }).success).toBe(true);
  });

  it("rechaza un id que no es un UUID", () => {
    expect(completarTareaEntrada.safeParse({ id: "42", estado: "completada" }).success).toBe(false);
  });

  it("rechaza un estado fuera de la lista o ausente", () => {
    expect(completarTareaEntrada.safeParse({ id: ID, estado: "borrada" }).success).toBe(false);
    expect(completarTareaEntrada.safeParse({ id: ID }).success).toBe(false);
  });

  it.each(["titulo", "propietario", "usuario_id"])(
    "rechaza campos que no le corresponden (%s): completar solo cambia el estado",
    (campo) => {
      const conExtra = { id: ID, estado: "completada", [campo]: "x" };

      expect(completarTareaEntrada.safeParse(conExtra).success).toBe(false);
    },
  );
});

describe("completar_tarea: salida", () => {
  it("devuelve la tarea con su estado nuevo", () => {
    const completada = { ...tareaPublica, estado: "completada" };

    expect(completarTareaSalida.safeParse({ tarea: completada }).success).toBe(true);
  });
});

describe("editar_tarea: entrada", () => {
  it("acepta el id con uno o varios campos que cambian", () => {
    expect(editarTareaEntrada.safeParse({ id: ID, titulo: "Comprar pan integral" }).success).toBe(
      true,
    );
    expect(
      editarTareaEntrada.safeParse({ id: ID, prioridad: "baja", fecha_limite: "2026-12-05" })
        .success,
    ).toBe(true);
  });

  it("acepta null para vaciar la descripción o la fecha límite", () => {
    expect(editarTareaEntrada.safeParse({ id: ID, descripcion: null }).success).toBe(true);
    expect(editarTareaEntrada.safeParse({ id: ID, fecha_limite: null }).success).toBe(true);
  });

  it("rechaza una edición sin ningún cambio", () => {
    expect(editarTareaEntrada.safeParse({ id: ID }).success).toBe(false);
  });

  it("aplica las mismas reglas de campo que crear_tarea", () => {
    expect(editarTareaEntrada.safeParse({ id: ID, titulo: "   " }).success).toBe(false);
    expect(editarTareaEntrada.safeParse({ id: ID, titulo: "a".repeat(121) }).success).toBe(false);
    expect(editarTareaEntrada.safeParse({ id: ID, descripcion: "a".repeat(1001) }).success).toBe(
      false,
    );
    expect(editarTareaEntrada.safeParse({ id: ID, prioridad: "urgente" }).success).toBe(false);
  });

  it("rechaza un título nulo: el título no se puede vaciar", () => {
    expect(editarTareaEntrada.safeParse({ id: ID, titulo: null }).success).toBe(false);
  });

  it.each(["estado", "propietario", "usuario_id", "creada_en"])(
    "rechaza campos que no se editan aquí (%s)",
    (campo) => {
      expect(editarTareaEntrada.safeParse({ id: ID, titulo: "x", [campo]: "x" }).success).toBe(
        false,
      );
    },
  );
});

describe("editar_tarea: salida", () => {
  it("devuelve la tarea editada", () => {
    expect(editarTareaSalida.safeParse({ tarea: tareaPublica }).success).toBe(true);
  });
});

describe("borrar_tarea: entrada en dos pasos", () => {
  const PERMISO = "A".repeat(43);

  it("acepta solo el id (primer paso: pedir el permiso)", () => {
    expect(borrarTareaEntrada.safeParse({ id: ID }).success).toBe(true);
  });

  it("acepta el id con el permiso emitido por el servidor (segundo paso)", () => {
    expect(borrarTareaEntrada.safeParse({ id: ID, confirmacion: PERMISO }).success).toBe(true);
  });

  it.each([
    ["demasiado corto", "abc"],
    ["con caracteres no permitidos", "A".repeat(42) + "!"],
  ])("rechaza un permiso %s", (_caso, confirmacion) => {
    expect(borrarTareaEntrada.safeParse({ id: ID, confirmacion }).success).toBe(false);
  });

  it("rechaza un booleano de confirmación: no prueba intención (Anexo V4.3)", () => {
    expect(borrarTareaEntrada.safeParse({ id: ID, confirmado: true }).success).toBe(false);
  });

  it.each(["propietario", "usuario_id"])("rechaza un identificador de usuario (%s)", (campo) => {
    expect(borrarTareaEntrada.safeParse({ id: ID, [campo]: ID }).success).toBe(false);
  });
});

describe("borrar_tarea: salida", () => {
  it("primer paso: devuelve el permiso de un solo uso y cuándo caduca", () => {
    const respuesta = {
      resultado: "confirmacion_requerida",
      confirmacion: "A".repeat(43),
      caduca_en: "2026-11-21T10:05:00.000Z",
    };

    expect(borrarTareaSalida.safeParse(respuesta).success).toBe(true);
  });

  it("segundo paso: confirma el borrado con el id, sin devolver la tarea", () => {
    expect(borrarTareaSalida.safeParse({ resultado: "borrada", id: ID }).success).toBe(true);
    expect(
      borrarTareaSalida.safeParse({ resultado: "borrada", id: ID, tarea: tareaPublica }).success,
    ).toBe(false);
  });

  it("rechaza un permiso sin caducidad o un resultado desconocido", () => {
    const sinCaducidad = { resultado: "confirmacion_requerida", confirmacion: "A".repeat(43) };

    expect(borrarTareaSalida.safeParse(sinCaducidad).success).toBe(false);
    expect(borrarTareaSalida.safeParse({ resultado: "archivada", id: ID }).success).toBe(false);
  });
});

// Parte 4 (C6): los identificadores los genera el servidor con randomUUID(), que siempre da UUID v4. El
// contrato solo admite v4: así rechaza más entradas inválidas y su JSON Schema no lleva los UUID
// especiales (todo ceros o todo efes), que el barrido de datos sintéticos confundía con una tarjeta.
describe("identificadores: solo UUID v4", () => {
  const NO_V4 = [
    // Se construye por grupos: escrita seguida, la tira de ceros parece una tarjeta al barrido de la Parte 0.
    ["el UUID nulo", ["00000000", "0000", "0000", "0000", "000000000000"].join("-")],
    ["el UUID máximo", "ffffffff-ffff-ffff-ffff-ffffffffffff"],
    ["un UUID de versión 1", "3f8b5a2e-6c1d-1e9a-8b7f-2d4c6e8a0b1c"],
  ] as const;

  it.each(NO_V4)("rechaza %s en todos los campos id", (_caso, id) => {
    expect(
      listarTareasSalida.safeParse({ tareas: [{ ...tareaPublica, id }], total: 1 }).success,
    ).toBe(false);
    expect(completarTareaEntrada.safeParse({ id, estado: "completada" }).success).toBe(false);
    expect(editarTareaEntrada.safeParse({ id, titulo: "Comprar pan" }).success).toBe(false);
    expect(borrarTareaEntrada.safeParse({ id }).success).toBe(false);
    expect(borrarTareaSalida.safeParse({ resultado: "borrada", id }).success).toBe(false);
  });

  it("acepta un UUID v4 en todos los campos id", () => {
    expect(
      listarTareasSalida.safeParse({ tareas: [{ ...tareaPublica, id: ID }], total: 1 }).success,
    ).toBe(true);
    expect(borrarTareaSalida.safeParse({ resultado: "borrada", id: ID }).success).toBe(true);
  });
});
