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

// Tarea tal como sale hacia el modelo y el widget: nunca lleva el propietario (matriz de finalidad).
export const tareaPublica = z.strictObject({
  id: z.uuid(),
  titulo: z.string().min(1).max(120),
  descripcion: z.string().max(1000).nullable(),
  prioridad,
  estado,
  fecha_limite: z.iso.date().nullable(),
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
