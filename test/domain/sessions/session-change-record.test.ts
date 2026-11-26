// Parte 12, T7 (S6.8, S8): el antes y el después de la auditoría de sesiones solo llevan identificadores e
// instantes ISO (nunca nombres ni datos del técnico). Funciones puras. Datos sintéticos.
import { describe, expect, it } from "vitest";
import type { WorkSession } from "../../../src/domain/sessions/session.ts";
import {
  sessionChange,
  sessionDeletion,
} from "../../../src/domain/sessions/session-change-record.ts";

const sesion: WorkSession = {
  id: "5555aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  taskId: "6666aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  ownerId: "0000aaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  startedAt: new Date("2026-11-20T09:00:00.000Z"),
  endedAt: new Date("2026-11-20T11:00:00.000Z"),
  createdAt: new Date("2026-11-20T09:00:00.000Z"),
  updatedAt: new Date("2026-11-20T11:00:00.000Z"),
  deletedAt: null,
};

describe("sessionChange", () => {
  it("guarda solo los instantes que cambian, en ISO, con el valor anterior y el nuevo", () => {
    const despues = { ...sesion, endedAt: new Date("2026-11-20T11:30:00.000Z") };

    expect(sessionChange(sesion, despues)).toEqual({
      before: { endedAt: "2026-11-20T11:00:00.000Z" },
      after: { endedAt: "2026-11-20T11:30:00.000Z" },
    });
  });

  it("recoge inicio y fin cuando cambian los dos", () => {
    const despues = {
      ...sesion,
      startedAt: new Date("2026-11-20T08:00:00.000Z"),
      endedAt: new Date("2026-11-20T12:00:00.000Z"),
    };

    expect(sessionChange(sesion, despues)).toEqual({
      before: { startedAt: "2026-11-20T09:00:00.000Z", endedAt: "2026-11-20T11:00:00.000Z" },
      after: { startedAt: "2026-11-20T08:00:00.000Z", endedAt: "2026-11-20T12:00:00.000Z" },
    });
  });

  it("una sesión abierta se registra con fin null", () => {
    const abierta = { ...sesion, endedAt: null };

    expect(sessionChange(abierta, sesion)).toEqual({
      before: { endedAt: null },
      after: { endedAt: "2026-11-20T11:00:00.000Z" },
    });
  });

  it("sin cambio real de instantes devuelve null", () => {
    const copia = { ...sesion, startedAt: new Date(sesion.startedAt), updatedAt: new Date() };

    expect(sessionChange(sesion, copia)).toBeNull();
  });
});

describe("sessionDeletion", () => {
  it("guarda tarea e instantes anteriores y ningún valor nuevo, sin propietario", () => {
    const registro = sessionDeletion(sesion);

    expect(registro).toEqual({
      before: {
        taskId: sesion.taskId,
        startedAt: "2026-11-20T09:00:00.000Z",
        endedAt: "2026-11-20T11:00:00.000Z",
      },
      after: null,
    });
    expect(JSON.stringify(registro)).not.toContain(sesion.ownerId);
  });
});
