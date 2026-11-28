// Parte 8, A3 (S5, S7 ALIAS-004, S8): el servidor real (index.ts) con PERSISTENCE=postgres guarda las
// tareas y la auditoría con el rol de la aplicación y la identidad con el rol de identidad, en la base de
// pruebas. Lo que crea una persona lo ve ella y no otra. Personas y tareas, sintéticas.
import type pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TaskServer } from "../../src/mcp/tool-scopes.ts";
import { migrateAll } from "../../src/persistence/migrate-all.ts";
import { conToken, emisor, entornoOAuthDePrueba } from "../auth/protected-server.ts";
import { callModern } from "../characterization/mcp-use/harness.ts";
import { identityPool, migratorPool } from "./test-database.ts";

const CLAVE = process.env.TEST_PGPASSWORD ?? "clave-sintetica-sin-uso";
const PEPE = `sintetico-pg-pepe-${String(Date.now())}`;
const LUIS = `sintetico-pg-luis-${String(Date.now())}`;

let migrator: pg.Pool;
let identity: pg.Pool;
let servidor: TaskServer;

beforeAll(async () => {
  migrator = migratorPool();
  identity = identityPool();
  await migrateAll({ migrator, identity });
  entornoOAuthDePrueba();
  for (const [clave, valor] of Object.entries({
    PERSISTENCE: "postgres",
    DB_HOST: process.env.TEST_PGHOST ?? "db",
    DB_PORT: "5432",
    DB_NAME: "mcp_app_test",
    APP_DB_USER: "test_app",
    APP_DB_PASSWORD: CLAVE,
    IDENTITY_DB_USER: "test_identity",
    IDENTITY_DB_PASSWORD: CLAVE,
  })) {
    vi.stubEnv(clave, valor);
  }
  vi.resetModules();
  servidor = (await import("../../index.ts")).default;
  servidor.__primeViews({
    "lista-tareas": { kind: "inline", js: "", css: "" },
    "mi-trabajo": { kind: "inline", js: "", css: "" },
    "mi-equipo": { kind: "inline", js: "", css: "" },
    "informe-mensual": { kind: "inline", js: "", css: "" },
    "resumen-tareas": { kind: "inline", js: "", css: "" },
  });
});

afterEach(async () => {
  const { rows } = await identity.query<{ tecnico_id: string }>(
    "SELECT tecnico_id FROM identity.identities WHERE issuer = $1 AND subject = ANY($2::text[])",
    [emisor.issuer, [PEPE, LUIS]],
  );
  const ids = rows.map((fila) => fila.tecnico_id);
  await migrator.query("DELETE FROM app.tasks WHERE owner_id = ANY($1::uuid[])", [ids]);
});

afterAll(async () => {
  await identity.query(
    "DELETE FROM identity.identities WHERE issuer = $1 AND subject = ANY($2::text[])",
    [emisor.issuer, [PEPE, LUIS]],
  );
  vi.unstubAllEnvs();
  vi.resetModules();
  await Promise.all([migrator.end(), identity.end()]);
});

const llamar = (name: string, args: Record<string, unknown>, sub: string) =>
  callModern(servidor, "tools/call", { name, arguments: args }, name, conToken(undefined, sub));

describe("A3: el servidor con PostgreSQL", () => {
  it("guarda la tarea, la identidad y la auditoría en la base, y otra persona no la ve", async () => {
    const creada = await llamar(
      "crear_tarea",
      { titulo: "Tarea sintetica PG", prioridad: "media", fecha_limite: "2030-01-15" },
      PEPE,
    );
    const { id } = (creada.message as { result: { structuredContent: { tarea: { id: string } } } })
      .result.structuredContent.tarea;

    const { rows: identidades } = await identity.query<{ tecnico_id: string }>(
      "SELECT tecnico_id FROM identity.identities WHERE issuer = $1 AND subject = $2",
      [emisor.issuer, PEPE],
    );
    const tecnicoId = identidades[0]?.tecnico_id;
    expect(tecnicoId).toBeDefined();

    const { rows: tareas } = await migrator.query<{ owner_id: string; title: string }>(
      "SELECT owner_id, title FROM app.tasks WHERE id = $1",
      [id],
    );
    expect(tareas).toEqual([{ owner_id: tecnicoId, title: "Tarea sintetica PG" }]);

    const { rows: auditoria } = await migrator.query<{ action: string; result: string }>(
      "SELECT action, result FROM app.audit_events WHERE subject = $1 AND resource = $2",
      [tecnicoId, id],
    );
    expect(auditoria).toEqual([{ action: "crear", result: "correcto" }]);

    const deLuis = await llamar("listar_tareas", {}, LUIS);
    expect(JSON.stringify(deLuis.message)).not.toContain(id);
    const dePepe = await llamar("listar_tareas", {}, PEPE);
    expect(JSON.stringify(dePepe.message)).toContain(id);
  });
});
