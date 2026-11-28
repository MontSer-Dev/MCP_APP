// Parte 6, C9 (S2.8): «Auditoría de cada escritura (usuario, acción, id de tarea, fecha), sin datos
// sensibles.» Refuerzo V4 (S5): «registrar pseudónimo técnico o ID interno, actor, acción, resultado,
// recurso, correlación». Refuerzo V3 (S6): sin prompts, tokens ni contenido. Decisión de L17: puerto de
// auditoría en el dominio; aquí, con el adaptador en memoria.
import { describe, expect, it } from "vitest";
import type { AuditEvent } from "../../src/domain/audit-log.ts";
import type { TaskService } from "../../src/domain/task-service.ts";
import { registerCompleteTask } from "../../src/mcp/tools/complete-task.ts";
import { registerCreateTask } from "../../src/mcp/tools/create-task.ts";
import { registerDeleteTask } from "../../src/mcp/tools/delete-task.ts";
import { registerEditTask } from "../../src/mcp/tools/edit-task.ts";
import { registerListTasks } from "../../src/mcp/tools/list-tasks.ts";
import { InMemoryAuditLog } from "../../src/persistence/in-memory-audit-log.ts";
import { createDeletePermits } from "../../src/security/delete-permits.ts";
import { ANA, llamar, montar, nuevoServicio, type Registrar, tecnico } from "./tool-harness.ts";

const LUIS = "0000aaaa-bbbb-4ccc-8ddd-00000000000b";
const TITULO = "Título privado de prueba";
const DESCRIPCION = "Descripción privada de prueba";

function escenario(registrars: readonly Registrar[], subject: string = ANA) {
  const service = nuevoServicio();
  const audit = new InMemoryAuditLog();
  const server = montar(service, registrars, subject, audit);
  return { service, audit, server };
}

async function crearComo(service: TaskService, subject: string) {
  return service.createTask(tecnico(subject), { title: TITULO, description: DESCRIPCION });
}

describe("C9: auditoría de las escrituras", () => {
  it("crear_tarea deja una entrada con usuario interno, acción, herramienta, tarea, resultado y fecha", async () => {
    const { audit, server } = escenario([registerCreateTask]);

    const resultado = await llamar(server, "crear_tarea", {
      titulo: TITULO,
      descripcion: DESCRIPCION,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    const id = (resultado.structuredContent as { tarea: { id: string } }).tarea.id;
    expect(audit.events()).toEqual<AuditEvent[]>([
      {
        occurredAt: expect.any(Date) as Date,
        subject: ANA,
        action: "crear",
        tool: "crear_tarea",
        resource: id,
        result: "correcto",
        code: null,
        correlation: null,
      },
    ]);
  });

  it("completar_tarea sobre una tarea ajena queda auditado como rechazado, con el código", async () => {
    const { service, audit, server } = escenario([registerCompleteTask]);
    const ajena = await crearComo(service, LUIS);

    await llamar(server, "completar_tarea", { id: ajena.id, estado: "completada" });

    expect(audit.events()).toMatchObject([
      {
        subject: ANA,
        action: "completar",
        tool: "completar_tarea",
        resource: ajena.id,
        result: "rechazado",
        code: "no_encontrada",
      },
    ]);
  });

  it("editar_tarea correcta queda auditada con su tarea", async () => {
    const { service, audit, server } = escenario([registerEditTask]);
    const propia = await crearComo(service, ANA);

    await llamar(server, "editar_tarea", { id: propia.id, titulo: "Otro título" });

    expect(audit.events()).toMatchObject([
      { action: "editar", tool: "editar_tarea", resource: propia.id, result: "correcto" },
    ]);
  });

  it("los dos pasos de borrar_tarea quedan auditados", async () => {
    const service = nuevoServicio();
    const audit = new InMemoryAuditLog();
    const permits = createDeletePermits();
    const server = montar(
      service,
      [(s, deps) => registerDeleteTask(s, { ...deps, permits })],
      ANA,
      audit,
    );
    const propia = await crearComo(service, ANA);

    const paso1 = await llamar(server, "borrar_tarea", { id: propia.id });
    const permiso = (paso1.structuredContent as { permiso: string }).permiso;
    await llamar(server, "borrar_tarea", { id: propia.id, permiso });

    expect(audit.events()).toMatchObject([
      { action: "borrar", resource: propia.id, result: "correcto" },
      { action: "borrar", resource: propia.id, result: "correcto" },
    ]);
  });

  it("un error interno queda auditado como error, sin usuario y con la referencia del mensaje", async () => {
    const service = nuevoServicio();
    const audit = new InMemoryAuditLog();
    const server = montar(service, [registerCreateTask], ANA, audit, () => {
      throw new Error("sin identidad");
    });

    const resultado = await llamar(server, "crear_tarea", {
      titulo: TITULO,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    const referencia = /Referencia: ([0-9a-f-]{36})\./.exec(
      (resultado.structuredContent as { mensaje: string }).mensaje,
    )?.[1];
    expect(referencia).toBeDefined();
    expect(audit.events()).toMatchObject([
      {
        subject: null,
        action: "crear",
        result: "error",
        code: "error_interno",
        correlation: referencia,
      },
    ]);
  });

  it("las lecturas no se auditan", async () => {
    const { audit, server } = escenario([registerListTasks]);

    await llamar(server, "listar_tareas", {});

    expect(audit.events()).toEqual([]);
  });

  it("ninguna entrada guarda el título ni la descripción de la tarea", async () => {
    const { service, audit, server } = escenario([registerCreateTask, registerEditTask]);
    const propia = await crearComo(service, ANA);

    await llamar(server, "crear_tarea", {
      titulo: TITULO,
      descripcion: DESCRIPCION,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });
    await llamar(server, "editar_tarea", { id: propia.id, descripcion: DESCRIPCION });

    expect(JSON.stringify(audit.events())).not.toMatch(/privad/i);
  });

  it("si la auditoría falla, la escritura ya hecha se devuelve y el fallo va al registro interno", async () => {
    const service = nuevoServicio();
    const registros: Record<string, unknown>[] = [];
    const audit = {
      record: () => Promise.reject(new Error("base de datos caída")),
    };
    const server = montar(service, [registerCreateTask], ANA, audit, undefined, (e) =>
      registros.push(e),
    );

    const resultado = await llamar(server, "crear_tarea", {
      titulo: TITULO,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    expect(resultado.isError).toBeUndefined();
    expect(registros).toMatchObject([
      { nivel: "error", evento: "auditoria_fallida", action: "crear", result: "correcto" },
    ]);
    expect(JSON.stringify(registros)).not.toMatch(/privad|caída/i);
  });

  it("el registro interno de una auditoría fallida no lleva el subject (CLAUDE.md: nunca subject ni tecnico_id)", async () => {
    const service = nuevoServicio();
    const registros: Record<string, unknown>[] = [];
    const audit = { record: () => Promise.reject(new Error("base de datos caída")) };
    const server = montar(service, [registerCreateTask], ANA, audit, undefined, (e) =>
      registros.push(e),
    );

    await llamar(server, "crear_tarea", {
      titulo: TITULO,
      prioridad: "media",
      fecha_limite: "2030-01-15",
    });

    expect(registros).toHaveLength(1);
    expect(registros[0]).not.toHaveProperty("subject");
    expect(JSON.stringify(registros)).not.toContain(ANA);
  });
});
