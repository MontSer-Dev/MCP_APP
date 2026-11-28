// Contratos Zod de las herramientas MCP (Parte 2, T4).
// Reglas de origen: catálogo y modelo de datos de la tarea del plan; docs/amenazas.md (AM-02: ninguna
// herramienta acepta identificadores de usuario; AM-22: la salida lleva solo campos permitidos y un
// tope de registros). Todos los objetos son estrictos: un campo desconocido invalida el mensaje.
import { z } from "zod";
import { CODIGOS_DE_ERROR } from "./error-codes.ts";

// Tope de tareas por respuesta (AM-22). El máximo por usuario es 500; la respuesta indica el total.
export const MAX_TAREAS_POR_RESPUESTA = 100;
export const MAX_TAREAS_POR_USUARIO = 500;

export const ESTADOS = ["pendiente", "completada"] as const;
export const PRIORIDADES = ["baja", "media", "alta"] as const;

const estado = z.enum(ESTADOS);
const prioridad = z.enum(PRIORIDADES);
// Campos que escribe la persona: se comparten entre crear_tarea y editar_tarea.
// El título se recorta antes de medirlo, así que un título solo con espacios cuenta como vacío.
const titulo = z.string().trim().min(1).max(120);
const descripcion = z.string().max(1000);
const fechaLimite = z.iso.date();
// Los identificadores de tarea los genera el servidor con randomUUID(), que siempre da UUID v4 (Parte 4):
// todos los campos id usan z.uuidv4().

// Parte 12 (S5): vínculos opcionales de la tarea con el catálogo. Son identificadores del catálogo (el mismo
// formato que las herramientas de catálogos de la Parte 11), nunca nombres de técnico ni datos del técnico.
const vinculosDeTarea = {
  cliente_id: z.uuidv4().optional(),
  subcliente_id: z.uuidv4().optional(),
  presupuesto_id: z.uuidv4().optional(),
  proyecto_id: z.uuidv4().optional(),
  bloque_id: z.uuidv4().optional(),
};

// Tarea tal como sale hacia el modelo y el widget: nunca lleva el propietario (matriz de finalidad).
export const tareaPublica = z.strictObject({
  id: z.uuidv4(),
  titulo,
  descripcion: descripcion.nullable(),
  prioridad,
  estado,
  fecha_limite: fechaLimite.nullable(),
  creada_en: z.iso.datetime(),
  actualizada_en: z.iso.datetime(),
  ...vinculosDeTarea,
});

export const listarTareasEntrada = z.strictObject({
  estado: estado.optional(),
  prioridad: prioridad.optional(),
});

export const listarTareasSalida = z.strictObject({
  tareas: z.array(tareaPublica).max(MAX_TAREAS_POR_RESPUESTA),
  total: z.number().int().min(0).max(MAX_TAREAS_POR_USUARIO),
});

// El servidor pone el id, el estado inicial (pendiente), las fechas y el propietario: la entrada no
// los admite. Título, prioridad y fecha límite son obligatorios (formulario único: también se exigen al modelo);
// descripción y vínculos de catálogo son opcionales.
export const crearTareaEntrada = z.strictObject({
  titulo,
  descripcion: descripcion.optional(),
  prioridad,
  fecha_limite: fechaLimite,
  ...vinculosDeTarea,
});

export const crearTareaSalida = z.strictObject({ tarea: tareaPublica });

// Errores hacia fuera: código de una lista cerrada y mensaje genérico, nunca detalles internos
// (CLAUDE.md; docs/amenazas.md, AM-06). El detalle va solo a los registros internos.
// Los códigos viven en un módulo sin Zod para que el widget también los use.
export { CODIGOS_DE_ERROR };

export const errorHerramienta = z.strictObject({
  codigo: z.enum(CODIGOS_DE_ERROR),
  mensaje: z.string().min(1).max(200),
});

// Cambia solo el estado, en los dos sentidos (catálogo: «la marca como completada o la devuelve a
// pendiente»). La autorización comprueba en el servidor que la tarea es del llamante (AM-03).
export const completarTareaEntrada = z.strictObject({
  id: z.uuidv4(),
  estado,
});

export const completarTareaSalida = z.strictObject({ tarea: tareaPublica });

// Solo App (catálogo): cambia título, descripción, prioridad o fecha límite, con las mismas reglas que
// crear_tarea. null vacía la descripción o la fecha; el título no se puede vaciar. El estado se cambia
// con completar_tarea. Tiene que llegar al menos un cambio.
const CAMPOS_EDITABLES = [
  "titulo",
  "descripcion",
  "prioridad",
  "fecha_limite",
  "cliente_id",
  "subcliente_id",
  "presupuesto_id",
  "proyecto_id",
  "bloque_id",
] as const;

export const editarTareaEntrada = z
  .strictObject({
    id: z.uuidv4(),
    titulo: titulo.optional(),
    descripcion: descripcion.nullable().optional(),
    prioridad: prioridad.optional(),
    fecha_limite: fechaLimite.nullable().optional(),
    // null vacía el vínculo (Parte 12).
    cliente_id: z.uuidv4().nullable().optional(),
    subcliente_id: z.uuidv4().nullable().optional(),
    presupuesto_id: z.uuidv4().nullable().optional(),
    proyecto_id: z.uuidv4().nullable().optional(),
    bloque_id: z.uuidv4().nullable().optional(),
  })
  .refine((edicion) => CAMPOS_EDITABLES.some((campo) => edicion[campo] !== undefined), {
    message: "Indica al menos un campo que cambiar.",
  });

export const editarTareaSalida = z.strictObject({ tarea: tareaPublica });

// Solo App, en dos pasos (docs/amenazas.md, AM-11; Anexo V4.3). Primer paso: sin permiso, el servidor
// emite uno de un solo uso, vinculado a usuario, tarea y caducidad. Segundo paso: con el permiso, la
// tarea queda borrada de forma lógica y auditada. Ningún booleano «confirmado» se acepta: no prueba
// intención. El permiso es opaco, en base64url, de al menos 256 bits (43 caracteres).
const permisoDeBorrado = z.string().regex(/^[A-Za-z0-9_-]{43,128}$/);

export const borrarTareaEntrada = z.strictObject({
  id: z.uuidv4(),
  confirmacion: permisoDeBorrado.optional(),
});

export const borrarTareaSalida = z.discriminatedUnion("resultado", [
  z.strictObject({
    resultado: z.literal("confirmacion_requerida"),
    confirmacion: permisoDeBorrado,
    caduca_en: z.iso.datetime(),
  }),
  z.strictObject({
    resultado: z.literal("borrada"),
    id: z.uuidv4(),
  }),
]);

// ---- Parte 11 (T7): catálogos y presupuestos --------------------------------------------------------------
// Nombres, departamentos y números los escribe la gente: son datos no fiables, con tope de longitud (S2;
// CLAUDE.md: Zod en toda entrada). Los identificadores los genera el servidor con randomUUID (UUID v4).
// Ninguna salida lleva identificadores de técnicos ni del llamante (D1): solo el catálogo.
export const MAX_RESULTADOS_BUSQUEDA = 50;
export const MAX_PRESUPUESTOS_POR_RESPUESTA = 100;

export const ENTIDADES_DE_CATALOGO = ["cliente", "subcliente", "proyecto", "bloque"] as const;
export const OPERACIONES_DE_CATALOGO = ["crear", "editar", "desactivar", "reactivar"] as const;
export const OPERACIONES_DE_PRESUPUESTO = [
  "crear",
  "editar",
  "desactivar",
  "reactivar",
  "borrar",
] as const;
export const ESTADOS_ABIERTO_CERRADO = ["abierto", "cerrado"] as const;

const nombreDeCatalogo = z.string().trim().min(1).max(120);
const departamentoDeBloque = z.string().trim().min(1).max(80);
const numeroDePresupuesto = z.string().trim().min(1).max(40);
const estadoAbiertoCerrado = z.enum(ESTADOS_ABIERTO_CERRADO);

const clienteBusquedaCampos = {
  id: z.uuidv4(),
  nombre: nombreDeCatalogo,
  activo: z.boolean(),
};

export const clienteBusqueda = z.strictObject(clienteBusquedaCampos);

// Cada entidad lleva su `tipo`: así una respuesta de gestionar_catalogo se distingue sin mirar la entrada.
export const entidadDeCatalogoPublica = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("cliente"), ...clienteBusquedaCampos }),
  z.strictObject({
    tipo: z.literal("subcliente"),
    id: z.uuidv4(),
    cliente_id: z.uuidv4(),
    nombre: nombreDeCatalogo,
    activo: z.boolean(),
  }),
  z.strictObject({
    tipo: z.literal("proyecto"),
    id: z.uuidv4(),
    nombre: nombreDeCatalogo,
    cliente_id: z.uuidv4().nullable(),
    estado: estadoAbiertoCerrado,
    activo: z.boolean(),
  }),
  z.strictObject({
    tipo: z.literal("bloque"),
    id: z.uuidv4(),
    departamento: departamentoDeBloque,
    nombre: nombreDeCatalogo,
    activo: z.boolean(),
  }),
]);

export const presupuestoPublico = z.strictObject({
  id: z.uuidv4(),
  numero: numeroDePresupuesto,
  cliente_id: z.uuidv4(),
  proyecto_id: z.uuidv4().nullable(),
  estado: estadoAbiertoCerrado,
  activo: z.boolean(),
});

// buscar_clientes (Modelo y App): ninguna, una o varias coincidencias, solo clientes activos. Un solo campo:
// no hay forma de pedir inactivos desde aquí.
export const buscarClientesEntrada = z.strictObject({ consulta: nombreDeCatalogo });

export const buscarClientesSalida = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("ninguna") }),
  z.strictObject({ status: z.literal("una"), cliente: clienteBusqueda }),
  z.strictObject({
    status: z.literal("varias"),
    clientes: z.array(clienteBusqueda).min(2).max(MAX_RESULTADOS_BUSQUEDA),
    truncated: z.boolean(),
  }),
]);

// listar_presupuestos (Modelo y App): los de un cliente o de un proyecto. Pedir inactivos solo lo permite el
// servicio a Administración; aquí solo se valida la forma.
export const listarPresupuestosEntrada = z
  .strictObject({
    cliente_id: z.uuidv4().optional(),
    proyecto_id: z.uuidv4().optional(),
    incluir_inactivos: z.boolean().optional(),
  })
  .refine((entrada) => entrada.cliente_id !== undefined || entrada.proyecto_id !== undefined, {
    message: "Indica un cliente o un proyecto.",
  });

export const listarPresupuestosSalida = z.strictObject({
  presupuestos: z.array(presupuestoPublico).max(MAX_PRESUPUESTOS_POR_RESPUESTA),
  total: z.number().int().min(0),
});

// Qué campos exige y cuáles admite cada combinación de operación y entidad. Los de las herramientas de gestión
// son un objeto plano estricto (el esquema JSON de una unión de nivel superior no es un objeto, y MCP exige un
// objeto) más esta tabla: un campo que la combinación no admite invalida el mensaje.
interface CamposPermitidos<Campo extends string> {
  readonly requeridos: readonly Campo[];
  readonly opcionales: readonly Campo[];
}

type EntradaConCampos<Campo extends string> = Partial<Record<Campo, unknown>>;

function revisarCampos<Campo extends string>(
  entrada: EntradaConCampos<Campo>,
  campos: readonly Campo[],
  permitidos: CamposPermitidos<Campo>,
  problema: (mensaje: string) => void,
): void {
  for (const campo of campos) {
    const valor = entrada[campo];
    const requerido = permitidos.requeridos.includes(campo);
    if (valor !== undefined && !requerido && !permitidos.opcionales.includes(campo)) {
      problema(`El campo ${campo} no se admite aquí.`);
    }
    if (requerido && (valor === undefined || valor === null)) problema(`Falta el campo ${campo}.`);
  }
}

// gestionar_catalogo (solo App, cualquier rol): una operación discriminada sobre una entidad.
// `confirmar_duplicado` lo manda la interfaz de confianza al confirmar el aviso. Como la visibilidad «solo
// App» es una promesa del host (H2), el servidor lo aplica igual para quien llame, con los mismos permisos:
// no es un control de seguridad, el control es la autorización de los servicios.
type CampoDeCatalogo =
  "id" | "nombre" | "departamento" | "cliente_id" | "estado" | "confirmar_duplicado";

const CAMPOS_DE_CATALOGO: readonly CampoDeCatalogo[] = [
  "id",
  "nombre",
  "departamento",
  "cliente_id",
  "estado",
  "confirmar_duplicado",
];

const SOLO_ID: CamposPermitidos<CampoDeCatalogo> = { requeridos: ["id"], opcionales: [] };

const PERMITIDOS_DE_CATALOGO: Record<
  (typeof OPERACIONES_DE_CATALOGO)[number],
  Record<(typeof ENTIDADES_DE_CATALOGO)[number], CamposPermitidos<CampoDeCatalogo>>
> = {
  crear: {
    cliente: { requeridos: ["nombre"], opcionales: ["confirmar_duplicado"] },
    subcliente: { requeridos: ["nombre", "cliente_id"], opcionales: ["confirmar_duplicado"] },
    proyecto: { requeridos: ["nombre"], opcionales: ["cliente_id", "confirmar_duplicado"] },
    bloque: { requeridos: ["departamento", "nombre"], opcionales: ["confirmar_duplicado"] },
  },
  editar: {
    cliente: { requeridos: ["id"], opcionales: ["nombre", "confirmar_duplicado"] },
    subcliente: { requeridos: ["id"], opcionales: ["nombre", "confirmar_duplicado"] },
    proyecto: {
      requeridos: ["id"],
      opcionales: ["nombre", "cliente_id", "estado", "confirmar_duplicado"],
    },
    bloque: { requeridos: ["id"], opcionales: ["departamento", "nombre", "confirmar_duplicado"] },
  },
  desactivar: { cliente: SOLO_ID, subcliente: SOLO_ID, proyecto: SOLO_ID, bloque: SOLO_ID },
  reactivar: { cliente: SOLO_ID, subcliente: SOLO_ID, proyecto: SOLO_ID, bloque: SOLO_ID },
};

export const gestionarCatalogoEntrada = z
  .strictObject({
    operacion: z.enum(OPERACIONES_DE_CATALOGO),
    entidad: z.enum(ENTIDADES_DE_CATALOGO),
    id: z.uuidv4().optional(),
    nombre: nombreDeCatalogo.optional(),
    departamento: departamentoDeBloque.optional(),
    // null solo vale al editar un proyecto: le quita el cliente.
    cliente_id: z.uuidv4().nullable().optional(),
    estado: estadoAbiertoCerrado.optional(),
    confirmar_duplicado: z.boolean().optional(),
  })
  .superRefine((entrada, contexto) => {
    const permitidos = PERMITIDOS_DE_CATALOGO[entrada.operacion][entrada.entidad];
    const problema = (message: string) => {
      contexto.addIssue({ code: "custom", message });
    };
    revisarCampos(entrada, CAMPOS_DE_CATALOGO, permitidos, problema);
    const quitaElCliente = entrada.operacion === "editar" && entrada.entidad === "proyecto";
    if (entrada.cliente_id === null && !quitaElCliente) problema("El cliente no puede ser nulo.");
    const cambios = permitidos.opcionales.filter((campo) => campo !== "confirmar_duplicado");
    if (entrada.operacion === "editar" && !cambios.some((campo) => entrada[campo] !== undefined)) {
      problema("Indica al menos un campo que cambiar.");
    }
  });

export const gestionarCatalogoSalida = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("guardado"), entidad: entidadDeCatalogoPublica }),
  z.strictObject({
    status: z.literal("posible_duplicado"),
    parecidos: z.array(entidadDeCatalogoPublica).max(MAX_RESULTADOS_BUSQUEDA),
  }),
]);

// gestionar_presupuestos (solo App, solo Administración): la autorización la decide `presupuesto_gestionar`
// en el servicio. Mismo diseño que gestionar_catalogo.
type CampoDePresupuesto =
  "id" | "numero" | "cliente_id" | "proyecto_id" | "estado" | "confirmacion";

const CAMPOS_DE_PRESUPUESTO: readonly CampoDePresupuesto[] = [
  "id",
  "numero",
  "cliente_id",
  "proyecto_id",
  "estado",
  "confirmacion",
];

const PERMITIDOS_DE_PRESUPUESTO: Record<
  (typeof OPERACIONES_DE_PRESUPUESTO)[number],
  CamposPermitidos<CampoDePresupuesto>
> = {
  crear: { requeridos: ["numero", "cliente_id"], opcionales: ["proyecto_id"] },
  editar: { requeridos: ["id"], opcionales: ["numero", "cliente_id", "proyecto_id", "estado"] },
  desactivar: { requeridos: ["id"], opcionales: [] },
  reactivar: { requeridos: ["id"], opcionales: [] },
  // El permiso de un solo uso solo tiene sentido al borrar (segundo paso); sin él, es el primer paso.
  borrar: { requeridos: ["id"], opcionales: ["confirmacion"] },
};

export const gestionarPresupuestosEntrada = z
  .strictObject({
    operacion: z.enum(OPERACIONES_DE_PRESUPUESTO),
    id: z.uuidv4().optional(),
    numero: numeroDePresupuesto.optional(),
    cliente_id: z.uuidv4().optional(),
    // null solo vale al editar: desvincula el presupuesto de su proyecto.
    proyecto_id: z.uuidv4().nullable().optional(),
    estado: estadoAbiertoCerrado.optional(),
    confirmacion: permisoDeBorrado.optional(),
  })
  .superRefine((entrada, contexto) => {
    const permitidos = PERMITIDOS_DE_PRESUPUESTO[entrada.operacion];
    const problema = (message: string) => {
      contexto.addIssue({ code: "custom", message });
    };
    revisarCampos(entrada, CAMPOS_DE_PRESUPUESTO, permitidos, problema);
    if (entrada.proyecto_id === null && entrada.operacion !== "editar") {
      problema("El proyecto no puede ser nulo.");
    }
    if (
      entrada.operacion === "editar" &&
      !permitidos.opcionales.some((campo) => entrada[campo] !== undefined)
    ) {
      problema("Indica al menos un campo que cambiar.");
    }
  });

export const gestionarPresupuestosSalida = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("guardado"), presupuesto: presupuestoPublico }),
  z.strictObject({ status: z.literal("borrado"), id: z.uuidv4() }),
  // Primer paso del borrado: el permiso de un solo uso (mismo formato que el de borrar_tarea).
  z.strictObject({
    status: z.literal("confirmacion_requerida"),
    confirmacion: permisoDeBorrado,
    caduca_en: z.iso.datetime(),
  }),
]);
