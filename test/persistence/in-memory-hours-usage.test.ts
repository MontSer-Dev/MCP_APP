// Parte 12, S10: HoursUsage en memoria. Cumple el contrato común.
import { randomUUID } from "node:crypto";
import type { WorkSession } from "../../src/domain/sessions/session.ts";
import type { Task } from "../../src/domain/task.ts";
import { InMemoryHoursUsage } from "../../src/persistence/in-memory-hours-usage.ts";
import { hoursUsageContract } from "./hours-usage-contract.ts";

hoursUsageContract("en memoria", () => {
  const tasks: Task[] = [];
  const sessions: WorkSession[] = [];
  return Promise.resolve({
    usage: new InMemoryHoursUsage(
      () => sessions,
      () => tasks,
    ),
    newCatalog: () =>
      Promise.resolve({
        clientId: randomUUID(),
        subclientId: randomUUID(),
        projectId: randomUUID(),
        blockId: randomUUID(),
        budgetId: randomUUID(),
      }),
    addTask: (task) => Promise.resolve(void tasks.push(task)),
    addSession: (session) => Promise.resolve(void sessions.push(session)),
  });
});
