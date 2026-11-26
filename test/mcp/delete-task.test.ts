// Parte 5, C5: borrar_tarea, solo para la App y en dos pasos (S1; V4.3; INT-001 e INT-002). Primer paso: sin
// permiso, el servidor emite uno de un solo uso y no borra nada. Segundo paso: con el permiso, se borra (borrado
// lógico). Un booleano «confirmado» no acredita intención (refuerzo V4): el contrato estricto lo rechaza.
import { conToken } from "../auth/protected-server.ts";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { describe, expect, it } from "vitest";
import { DomainError } from "../../src/domain/errors.ts";
import type { TaskService } from "../../src/domain/task-service.ts";
import { borrarTareaSalida, errorHerramienta } from "../../src/mcp/contracts.ts";
import { registerDeleteTask } from "../../src/mcp/tools/delete-task.ts";
import { createDeletePermits } from "../../src/security/delete-permits.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { AHORA, ANA, llamar, montar, nuevoServicio, OTRO, tecnico, texto } from "./tool-harness.ts";

function escenario() {
  let ahora = AHORA;
  const permisos = createDeletePermits({ now: () => ahora });
  const service = nuevoServicio();
  const servidorDe = (sujeto: string): TaskServer =>
    montar(
      service,
      [(server, deps) => registerDeleteTask(server, { ...deps, permits: permisos })],
      sujeto,
    );
  return {
    service,
    servidor: servidorDe(ANA),
    servidorDe,
    avanzar: (ms: number) => {
      ahora = new Date(ahora.getTime() + ms);
    },
  };
}

async function existe(service: TaskService, sujeto: string, id: string): Promise<boolean> {
  try {
    await service.getTask(tecnico(sujeto), id);
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.code === "no_encontrada") return false;
    throw error;
  }
}

async function pedirPermiso(servidor: TaskServer, id: string): Promise<string> {
  const resultado = await llamar(servidor, "borrar_tarea", { id });
  const salida = borrarTareaSalida.parse(resultado.structuredContent);
  if (salida.resultado !== "confirmacion_requerida") throw new Error("se esperaba un permiso");
  return salida.confirmacion;
}

describe("C5: borrar_tarea es solo para la App", () => {
  it("el servidor la declara con visibility app", async () => {
    const { message } = await callModern(
      escenario().servidor,
      "tools/list",
      {},
      undefined,
      conToken(),
    );

    const { tools } = (message as { result: { tools: { name: string; _meta?: unknown }[] } })
      .result;
    expect(tools.find((tool) => tool.name === "borrar_tarea")?._meta).toMatchObject({
      ui: { visibility: ["app"] },
    });
  });
});

describe("C5: primer paso, sin permiso (INT-001)", () => {
  it("devuelve un permiso que caduca en 2 minutos y no borra nada", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });

    const resultado = await llamar(servidor, "borrar_tarea", { id: tarea.id });

    const salida = borrarTareaSalida.parse(resultado.structuredContent);
    if (salida.resultado !== "confirmacion_requerida") throw new Error("se esperaba un permiso");
    expect(salida.confirmacion).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(salida.caduca_en).toBe("2026-11-22T10:02:00.000Z");
    expect(await existe(service, ANA, tarea.id)).toBe(true);
  });

  it("el permiso no aparece en el texto, solo en los datos estructurados", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });

    const resultado = await llamar(servidor, "borrar_tarea", { id: tarea.id });

    const { confirmacion } = resultado.structuredContent as { confirmacion: string };
    expect(texto(resultado)).not.toContain(confirmacion);
    expect(texto(resultado)).toContain("Confirma el borrado en la App.");
  });

  it("una tarea de otro propietario responde no_encontrada y no emite permiso", async () => {
    const { service, servidor } = escenario();
    const ajena = await service.createTask(tecnico(OTRO), { title: "Tarea ajena" });

    const resultado = await llamar(servidor, "borrar_tarea", { id: ajena.id });

    expect(errorHerramienta.parse(resultado.structuredContent).codigo).toBe("no_encontrada");
    expect(await existe(service, OTRO, ajena.id)).toBe(true);
  });

  it("un booleano «confirmado» no sirve: el contrato lo rechaza y no se borra", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });

    const resultado = await llamar(servidor, "borrar_tarea", { id: tarea.id, confirmado: true });

    expect(resultado.isError).toBe(true);
    expect(await existe(service, ANA, tarea.id)).toBe(true);
  });
});

describe("C5: segundo paso, con permiso (INT-002)", () => {
  it("con el permiso válido borra la tarea", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });
    const confirmacion = await pedirPermiso(servidor, tarea.id);

    const resultado = await llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion });

    expect(borrarTareaSalida.parse(resultado.structuredContent)).toEqual({
      resultado: "borrada",
      id: tarea.id,
    });
    expect(await existe(service, ANA, tarea.id)).toBe(false);
    expect(texto(resultado)).toContain("Tarea borrada.");
  });

  it("reutilizar el permiso se deniega", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });
    const confirmacion = await pedirPermiso(servidor, tarea.id);
    await llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion });

    const repetido = await llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion });

    expect(errorHerramienta.parse(repetido.structuredContent).codigo).toBe(
      "confirmacion_requerida",
    );
  });

  it("el permiso de una tarea no sirve para otra, y la otra no se borra", async () => {
    const { service, servidor } = escenario();
    const a = await service.createTask(tecnico(ANA), { title: "Tarea A" });
    const b = await service.createTask(tecnico(ANA), { title: "Tarea B" });
    const confirmacion = await pedirPermiso(servidor, a.id);

    const resultado = await llamar(servidor, "borrar_tarea", { id: b.id, confirmacion });

    expect(errorHerramienta.parse(resultado.structuredContent).codigo).toBe(
      "confirmacion_requerida",
    );
    expect(await existe(service, ANA, a.id)).toBe(true);
    expect(await existe(service, ANA, b.id)).toBe(true);
  });

  it("el permiso de otro usuario no sirve", async () => {
    const { service, servidorDe } = escenario();
    const deOtro = await service.createTask(tecnico(OTRO), { title: "Tarea ajena" });
    const confirmacion = await pedirPermiso(servidorDe(OTRO), deOtro.id);

    const resultado = await llamar(servidorDe(ANA), "borrar_tarea", {
      id: deOtro.id,
      confirmacion,
    });

    expect(resultado.isError).toBe(true);
    expect(await existe(service, OTRO, deOtro.id)).toBe(true);
  });

  it("un permiso caducado se deniega y la tarea no se borra", async () => {
    const { service, servidor, avanzar } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });
    const confirmacion = await pedirPermiso(servidor, tarea.id);
    avanzar(120_001);

    const resultado = await llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion });

    expect(errorHerramienta.parse(resultado.structuredContent)).toEqual({
      codigo: "confirmacion_requerida",
      mensaje: "La confirmación ha caducado o no es válida. Vuelve a intentarlo.",
    });
    expect(await existe(service, ANA, tarea.id)).toBe(true);
  });

  it("un permiso inventado se deniega", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });

    const resultado = await llamar(servidor, "borrar_tarea", {
      id: tarea.id,
      confirmacion: "A".repeat(43),
    });

    expect(resultado.isError).toBe(true);
    expect(await existe(service, ANA, tarea.id)).toBe(true);
  });

  it("dos usos simultáneos del mismo permiso: exactamente uno borra", async () => {
    const { service, servidor } = escenario();
    const tarea = await service.createTask(tecnico(ANA), { title: "Comprar pan" });
    const confirmacion = await pedirPermiso(servidor, tarea.id);

    const resultados = await Promise.all([
      llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion }),
      llamar(servidor, "borrar_tarea", { id: tarea.id, confirmacion }),
    ]);

    const borradas = resultados.filter(
      (r) => (r.structuredContent as { resultado?: string } | undefined)?.resultado === "borrada",
    );
    expect(borradas).toHaveLength(1);
  });
});
