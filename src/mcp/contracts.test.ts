// Pruebas de los contratos Zod de las herramientas (Parte 2, T4).
// Cada prueba corresponde a una regla del plan (catálogo y modelo de datos de la tarea) o del
// modelo de amenazas (docs/amenazas.md: AM-02 sin identificadores de usuario, AM-22 salida mínima).
import { describe, expect, it } from "vitest";
import { listarTareasEntrada, listarTareasSalida, MAX_TAREAS_POR_RESPUESTA } from "./contracts.ts";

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
