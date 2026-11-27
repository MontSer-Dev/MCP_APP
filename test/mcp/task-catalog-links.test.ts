// Parte 12 (S5, S7, prueba 10): crear_tarea, editar_tarea y listar_tareas con cliente, subcliente,
// presupuesto, proyecto y bloque. Los campos son opcionales: sin ellos, todo sigue igual. Datos sintéticos.
import { describe, expect, it } from "vitest";
import {
  crearTareaSalida,
  editarTareaSalida,
  listarTareasSalida,
} from "../../src/mcp/contracts.ts";
import { registerCreateTask } from "../../src/mcp/tools/create-task.ts";
import { registerEditTask } from "../../src/mcp/tools/edit-task.ts";
import { registerListTasks } from "../../src/mcp/tools/list-tasks.ts";
import { servidorProtegido } from "../auth/protected-server.ts";
import {
  ANA,
  CAT,
  llamar,
  montar,
  nuevoServicio,
  nuevoServicioConCatalogo,
  texto,
} from "./tool-harness.ts";

const VINCULOS = {
  cliente_id: CAT.clienteA,
  subcliente_id: CAT.subclienteA,
  presupuesto_id: CAT.presupuestoA,
  proyecto_id: CAT.proyecto,
  bloque_id: CAT.bloque,
};

describe("crear_tarea con vínculos", () => {
  it("crea con los cinco vínculos y los devuelve", async () => {
    const server = montar(await nuevoServicioConCatalogo(), [registerCreateTask]);

    const r = await llamar(server, "crear_tarea", {
      titulo: "Informe",
      ...VINCULOS,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    expect(r.isError).toBeUndefined();
    expect(crearTareaSalida.parse(r.structuredContent).tarea).toMatchObject(VINCULOS);
  });

  it("prueba 10: un presupuesto de otro cliente se rechaza con mensaje genérico y no crea nada", async () => {
    const service = await nuevoServicioConCatalogo();
    const server = montar(service, [registerCreateTask]);

    const r = await llamar(server, "crear_tarea", {
      titulo: "Informe",
      prioridad: "media",
      fecha_limite: "2030-01-15",
      cliente_id: CAT.clienteA,
      presupuesto_id: CAT.presupuestoB,
    });

    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("El presupuesto no pertenece al cliente indicado.");
    expect(texto(r)).not.toContain(CAT.presupuestoB);
    expect((await service.listTasks({ id: ANA, role: "tecnico" }, {})).total).toBe(0);
  });

  it("rechaza un campo desconocido y un id que no es uuid", async () => {
    const server = montar(await nuevoServicioConCatalogo(), [registerCreateTask]);

    const desconocido = await llamar(server, "crear_tarea", {
      titulo: "x",
      tecnico_id: ANA,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });
    const malo = await llamar(server, "crear_tarea", {
      titulo: "x",
      cliente_id: "no-es-uuid",
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    expect(desconocido.isError).toBe(true);
    expect(malo.isError).toBe(true);
  });

  it("sin vínculos sigue igual que antes: la tarea no lleva ningún campo de vínculo", async () => {
    const server = montar(nuevoServicio(), [registerCreateTask]);

    const r = await llamar(server, "crear_tarea", {
      titulo: "Comprar pan",
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    const { tarea } = crearTareaSalida.parse(r.structuredContent);
    expect(Object.keys(tarea).sort()).toEqual(
      [
        "actualizada_en",
        "creada_en",
        "descripcion",
        "estado",
        "fecha_limite",
        "id",
        "prioridad",
        "titulo",
      ].sort(),
    );
  });

  it("la salida nunca incluye nombres de técnico ni tecnico_id", async () => {
    const server = montar(await nuevoServicioConCatalogo(), [registerCreateTask]);

    const r = await llamar(server, "crear_tarea", {
      titulo: "Informe",
      ...VINCULOS,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    const salida = JSON.stringify(r);
    expect(salida).not.toContain("tecnico_id");
    expect(salida).not.toContain("owner");
    expect(salida).not.toContain(ANA);
  });
});

describe("editar_tarea con vínculos", () => {
  it("añade, cambia y vacía vínculos", async () => {
    const service = await nuevoServicioConCatalogo();
    const server = montar(service, [registerCreateTask, registerEditTask]);
    const creada = crearTareaSalida.parse(
      (
        await llamar(server, "crear_tarea", {
          titulo: "Base",
          prioridad: "media",
          fecha_limite: "2030-01-15",
        })
      ).structuredContent,
    ).tarea;

    const a = await llamar(server, "editar_tarea", {
      id: creada.id,
      cliente_id: CAT.clienteA,
      presupuesto_id: CAT.presupuestoA,
    });
    expect(editarTareaSalida.parse(a.structuredContent).tarea).toMatchObject({
      cliente_id: CAT.clienteA,
      presupuesto_id: CAT.presupuestoA,
    });

    const v = await llamar(server, "editar_tarea", { id: creada.id, presupuesto_id: null });
    const tarea = editarTareaSalida.parse(v.structuredContent).tarea;
    expect(tarea.cliente_id).toBe(CAT.clienteA);
    expect(tarea.presupuesto_id ?? null).toBeNull();
  });

  it("prueba 10: cambiar a un presupuesto de otro cliente se rechaza", async () => {
    const service = await nuevoServicioConCatalogo();
    const server = montar(service, [registerCreateTask, registerEditTask]);
    const creada = crearTareaSalida.parse(
      (
        await llamar(server, "crear_tarea", {
          titulo: "Base",
          prioridad: "media",
          fecha_limite: "2030-01-15",
          cliente_id: CAT.clienteA,
        })
      ).structuredContent,
    ).tarea;

    const r = await llamar(server, "editar_tarea", {
      id: creada.id,
      presupuesto_id: CAT.presupuestoB,
    });

    expect(r.isError).toBe(true);
    expect(texto(r)).toContain("El presupuesto no pertenece al cliente indicado.");
  });

  it("un vínculo cuenta como campo a cambiar; sin ninguno sigue rechazándose (comportamiento previo)", async () => {
    const server = montar(await nuevoServicioConCatalogo(), [registerEditTask]);

    const r = await llamar(server, "editar_tarea", { id: "3f8b5a2e-6c1d-4e9a-8b7f-2d4c6e8a0b1c" });

    expect(r.isError).toBe(true);
  });
});

describe("listar_tareas con vínculos", () => {
  it("devuelve los vínculos de cada tarea y omite los ausentes", async () => {
    const service = await nuevoServicioConCatalogo();
    const server = montar(service, [registerCreateTask]);
    await llamar(server, "crear_tarea", {
      prioridad: "media",
      fecha_limite: "2030-01-15",
      titulo: "Con",
      cliente_id: CAT.clienteA,
      proyecto_id: CAT.proyecto,
    });
    await llamar(server, "crear_tarea", {
      titulo: "Sin",
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });
    const lista = servidorProtegido();
    registerListTasks(lista, {
      taskService: service,
      currentActor: () => Promise.resolve({ id: ANA, role: "tecnico" }),
    });
    lista.__primeViews({ "lista-tareas": { kind: "inline", js: "", css: "" } });

    const r = await llamar(lista, "listar_tareas", {});

    const { tareas } = listarTareasSalida.parse(r.structuredContent);
    const con = tareas.find((t) => t.titulo === "Con");
    const sin = tareas.find((t) => t.titulo === "Sin");
    expect(con).toMatchObject({ cliente_id: CAT.clienteA, proyecto_id: CAT.proyecto });
    expect(sin).not.toHaveProperty("cliente_id");
    expect(JSON.stringify(r)).not.toContain("tecnico_id");
  });
});
