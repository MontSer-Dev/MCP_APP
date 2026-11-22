// Contratos Zod de las herramientas MCP (Parte 2, T4).
// Reglas de origen: catálogo y modelo de datos de la tarea del plan; docs/amenazas.md (AM-02: ninguna
// herramienta acepta identificadores de usuario; AM-22: la salida lleva solo campos permitidos y un
// tope de registros). Todos los objetos son estrictos: un campo desconocido invalida el mensaje.
import { z } from "zod";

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
// los admite. Sin prioridad, el dominio usará la prioridad por defecto (Parte 3).
export const crearTareaEntrada = z.strictObject({
  titulo,
  descripcion: descripcion.optional(),
  prioridad: prioridad.optional(),
  fecha_limite: fechaLimite.optional(),
});

export const crearTareaSalida = z.strictObject({ tarea: tareaPublica });

// Errores hacia fuera: código de una lista cerrada y mensaje genérico, nunca detalles internos
// (CLAUDE.md; docs/amenazas.md, AM-06). El detalle va solo a los registros internos.
export const CODIGOS_DE_ERROR = [
  "entrada_invalida",
  "no_encontrada",
  "limite_alcanzado",
  "confirmacion_requerida",
  "no_autorizado",
  "error_interno",
] as const;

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
const CAMPOS_EDITABLES = ["titulo", "descripcion", "prioridad", "fecha_limite"] as const;

export const editarTareaEntrada = z
  .strictObject({
    id: z.uuidv4(),
    titulo: titulo.optional(),
    descripcion: descripcion.nullable().optional(),
    prioridad: prioridad.optional(),
    fecha_limite: fechaLimite.nullable().optional(),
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
