// Comando de importación de extremo a extremo contra PostgreSQL REAL (Parte 11, T8; S3.6 a S3.8, S4, S6, S9).
// Ejecuta `runImportCli` con `PostgresCatalogRepository` sobre el rol de la APLICACIÓN (solo INSERT, SELECT y
// UPDATE) y libros .xlsx SINTÉTICOS creados en un directorio temporal fuera del repositorio.
// La base de pruebas es compartida: todos los nombres llevan una marca aleatoria de esta ejecución, se cuentan y
// comparan SOLO las filas propias (por marca) y la limpieza borra solo lo propio con el dueño del esquema.
import { createHash, randomInt } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EXIT_CODES, runImportCli } from "../../src/import/cli.ts";
import { IMPORT_ACTOR_ID } from "../../src/import/apply.ts";
import { runMigrations } from "../../src/persistence/migrations.ts";
import { PostgresCatalogRepository } from "../../src/persistence/postgres-catalog-repository.ts";
import { appPool, migratorPool } from "../persistence/test-database.ts";
import { buildXlsx, type BuilderSheet } from "./xlsx-builder.ts";

// Marcas aleatorias (solo letras: sin dígitos repetidos que parezcan datos reales). `RUN` es común a toda la
// ejecución (limpieza); `MARK` cambia en cada prueba (`beforeEach`), así cada una cuenta solo lo suyo.
const letters = (n: number): string =>
  Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz"[randomInt(0, 23)]).join("");
const RUN = letters(10);
let MARK = RUN;
// Para buscar lo propio con ILIKE (solo letras: sin comodines). OWN, de la prueba; CLEAN, de toda la ejecución.
let OWN = `%${MARK}%`;
const CLEAN = `%${RUN}%`;

let app: pg.Pool;
let repository: PostgresCatalogRepository;
const dir = mkdtempSync(join(tmpdir(), "importacion-pg-"));

beforeEach(() => {
  MARK = RUN + letters(4);
  OWN = `%${MARK}%`;
});

// Como el resto de las pruebas de integración, aplica las migraciones antes de empezar: en la CI la base nace
// vacía y este fichero puede arrancar antes que otro que cree el esquema (sin esto, la primera importación
// fallaba con «error interno» porque no existían las tablas; en una base ya migrada no se nota).
const MIGRATIONS = fileURLToPath(new URL("../../migrations/app", import.meta.url));

beforeAll(async () => {
  const owner = migratorPool();
  try {
    await runMigrations(owner, MIGRATIONS, "app");
  } finally {
    await owner.end();
  }
  app = appPool();
  repository = new PostgresCatalogRepository(app);
});

afterAll(async () => {
  await app.end();
  rmSync(dir, { recursive: true, force: true });
  // Solo las filas propias (por marca), con el dueño del esquema y en orden de claves ajenas. La auditoría
  // de cambios es de solo añadir y no se toca.
  const owner = migratorPool();
  try {
    await owner.query("DELETE FROM app.blocks WHERE name ILIKE $1 OR department ILIKE $1", [CLEAN]);
    await owner.query("DELETE FROM app.projects WHERE name ILIKE $1", [CLEAN]);
    await owner.query(
      "DELETE FROM app.subclients WHERE name ILIKE $1 OR client_id IN (SELECT id FROM app.clients WHERE name ILIKE $1)",
      [CLEAN],
    );
    await owner.query("DELETE FROM app.clients WHERE name ILIKE $1", [CLEAN]);
  } finally {
    await owner.end();
  }
});

// Espacio de ancho cero, construido en tiempo de ejecución (un literal invisible en el fichero es ilegible).
const ZERO_WIDTH_SPACE = String.fromCodePoint(0x200b);

let counter = 0;
function fixture(sheets: BuilderSheet[]): { file: string; sha: string } {
  counter += 1;
  const buffer = buildXlsx(sheets);
  // El nombre del fichero no lleva la marca: así se puede comprobar que el informe no la contiene.
  const file = join(dir, `catalogos-${String(counter)}.xlsx`);
  writeFileSync(file, buffer);
  return { file, sha: createHash("sha256").update(buffer).digest("hex") };
}

async function run(argv: string[]): Promise<{ exit: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const exit = await runImportCli(argv, {
    repository,
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  });
  return { exit, stdout: out.join(""), stderr: err.join("") };
}

// Filas propias de cada tabla y entradas de auditoría de esas filas, leídas con el rol de la aplicación.
async function ownIds(): Promise<
  Record<"cliente" | "subcliente" | "proyecto" | "bloque", string[]>
> {
  const ids = async (sql: string): Promise<string[]> =>
    (await app.query<{ id: string }>(sql, [OWN])).rows.map((row) => row.id);
  return {
    cliente: await ids("SELECT id FROM app.clients WHERE name ILIKE $1"),
    subcliente: await ids(
      "SELECT id FROM app.subclients WHERE name ILIKE $1 OR client_id IN (SELECT id FROM app.clients WHERE name ILIKE $1)",
    ),
    proyecto: await ids("SELECT id FROM app.projects WHERE name ILIKE $1"),
    bloque: await ids("SELECT id FROM app.blocks WHERE name ILIKE $1 OR department ILIKE $1"),
  };
}

async function ownNames(table: "clients" | "projects"): Promise<string[]> {
  const { rows } = await app.query<{ name: string }>(
    `SELECT name FROM app.${table} WHERE name ILIKE $1`,
    [OWN],
  );
  // Ordenado en JS (la intercalación de la base no coincide con la de `.sort()`).
  return rows.map((row) => row.name).sort();
}

interface AuditRow {
  actor: string;
  action: string;
  resource_type: string;
  resource: string;
}

async function auditOf(ids: string[]): Promise<AuditRow[]> {
  const { rows } = await app.query<AuditRow>(
    `SELECT actor::text AS actor, action, resource_type, resource::text AS resource
       FROM app.audit_changes WHERE resource::text = ANY($1::text[]) ORDER BY resource_type, resource`,
    [ids],
  );
  return rows;
}

const allOwnIds = (ids: Awaited<ReturnType<typeof ownIds>>): string[] => Object.values(ids).flat();

// Un libro sintético con un cliente, un subcliente, un proyecto (cerrado) y un bloque, todo con la marca.
function sheetsFor(tag: string): BuilderSheet[] {
  return [
    {
      name: "Clientes",
      rows: [
        ["Nombre"],
        [`Cliente Ejemplo ${tag} ${MARK} Alfa`],
        [`Cliente Ejemplo ${tag} ${MARK} Beta`],
      ],
    },
    {
      name: "Subclientes",
      rows: [
        ["Cliente", "Nombre"],
        [`Cliente Ejemplo ${tag} ${MARK} Alfa`, `Subcliente Ejemplo ${tag} ${MARK}`],
      ],
    },
    {
      name: "Proyectos",
      rows: [
        ["Nombre", "Cliente", "Estado"],
        [`Proyecto Ejemplo ${tag} ${MARK}`, `Cliente Ejemplo ${tag} ${MARK} Beta`, "cerrado"],
      ],
    },
    {
      name: "Bloques",
      rows: [
        ["Departamento", "Nombre"],
        [`Departamento Ejemplo ${tag} ${MARK}`, `Bloque Ejemplo ${tag} ${MARK}`],
      ],
    },
  ];
}

describe("importación contra PostgreSQL: ejecución en seco y huella", () => {
  it("la ejecución en seco informa y no cambia la base, y aplicar sin huella o con otra tampoco escribe", async () => {
    const { file, sha } = fixture(sheetsFor("seco"));
    const before = await ownIds();

    const dry = await run([file]);
    const noHash = await run([file, "--aplicar"]);
    const wrongHash = await run([
      file,
      "--aplicar",
      "--sha256",
      createHash("sha256").update("otro").digest("hex"),
    ]);

    expect(dry.exit).toBe(EXIT_CODES.ok);
    expect(dry.stdout).toContain("en seco");
    expect(dry.stdout).toContain(sha);
    expect(dry.stdout).toContain("Clientes: 2 leídas, 0 vacías, 2 válidas");
    expect(noHash.exit).toBe(EXIT_CODES.usage);
    expect(wrongHash.exit).toBe(EXIT_CODES.hashMismatch);
    expect(await ownIds()).toEqual(before);
    expect(await auditOf(allOwnIds(before))).toEqual([]);
  });
});

describe("importación contra PostgreSQL: --aplicar", () => {
  it("crea los cuatro tipos con claves ajenas reales, audita cada alta y es idempotente", async () => {
    const { file, sha } = fixture(sheetsFor("aplicar"));

    const first = await run([file, "--aplicar", "--sha256", sha]);

    expect(first.exit).toBe(EXIT_CODES.ok);
    expect(first.stdout).toContain("Creados: 2 clientes, 1 subclientes, 1 proyectos, 1 bloques");
    const ids = await ownIds();
    expect(ids.cliente).toHaveLength(2);
    expect(ids.subcliente).toHaveLength(1);
    expect(ids.proyecto).toHaveLength(1);
    expect(ids.bloque).toHaveLength(1);

    // El proyecto quedó cerrado y vinculado a su cliente (clave ajena real).
    const project = await app.query<{ status: string; client: string }>(
      "SELECT p.status, c.name AS client FROM app.projects p JOIN app.clients c ON c.id = p.client_id WHERE p.name ILIKE $1",
      [OWN],
    );
    expect(project.rows).toEqual([
      { status: "cerrado", client: `Cliente Ejemplo aplicar ${MARK} Beta` },
    ]);
    const child = await app.query<{ client: string }>(
      "SELECT c.name AS client FROM app.subclients s JOIN app.clients c ON c.id = s.client_id WHERE s.name ILIKE $1",
      [OWN],
    );
    expect(child.rows).toEqual([{ client: `Cliente Ejemplo aplicar ${MARK} Alfa` }]);

    // Cada alta deja su entrada con el actor de importación, la acción `crear` y el recurso correcto.
    const audit = await auditOf(allOwnIds(ids));
    for (const [type, list] of Object.entries(ids)) {
      for (const id of list) {
        expect(audit).toContainEqual({
          actor: IMPORT_ACTOR_ID,
          action: "crear",
          resource_type: type,
          resource: id,
        });
      }
    }
    // Las altas son `crear`; el cierre del proyecto es una edición de ESE proyecto.
    const projectId = ids.proyecto[0] ?? "";
    expect(audit.filter((row) => row.resource === projectId).map((row) => row.action)).toContain(
      "crear",
    );
    expect(audit.filter((row) => row.action === "crear")).toHaveLength(5);

    // Segunda ejecución: no crea nada nuevo ni duplica la auditoría.
    const second = await run([file, "--aplicar", "--sha256", sha]);
    expect(second.exit).toBe(EXIT_CODES.ok);
    expect(second.stdout).toContain("Creados: 0 clientes, 0 subclientes, 0 proyectos, 0 bloques");
    expect(await ownIds()).toEqual(ids);
    expect(await auditOf(allOwnIds(ids))).toEqual(audit);
  });
});

describe("importación contra PostgreSQL: filas rechazadas", () => {
  it("no aplica con rechazos salvo --permitir-rechazos, y entonces solo importa lo válido", async () => {
    const valid = `Cliente Ejemplo rechazos ${MARK}`;
    const { file, sha } = fixture([
      { name: "Clientes", rows: [["Nombre"], [valid], [`${MARK}${"a".repeat(121)}`]] },
      ...sheetsFor("rechazos")
        .slice(1)
        .map((sheet) =>
          // Hojas hijas vacías (solo cabecera): los hijos de la hoja de ejemplo no existen en este libro.
          ({ name: sheet.name, rows: sheet.rows.slice(0, 1) }),
        ),
    ]);

    const blocked = await run([file, "--aplicar", "--sha256", sha]);

    expect(blocked.exit).toBe(EXIT_CODES.rejections);
    expect(blocked.stdout).toContain("TOO_LONG");
    expect(await ownNames("clients")).toEqual([]);

    const allowed = await run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);

    expect(allowed.exit).toBe(EXIT_CODES.ok);
    expect(await ownNames("clients")).toEqual([valid]);
  });
});

describe("importación contra PostgreSQL: nombre parecido a uno existente (S3.10, S9)", () => {
  it("un nombre sin mayúsculas ni acentos igual a uno existente no se crea ni se audita, y el informe no lleva valores", async () => {
    const existing = `Cliente Ejemplo Árbol ${MARK}`;
    const similar = `CLIENTE EJEMPLO ARBOL ${MARK}`;
    const other = `Cliente Ejemplo Nuevo ${MARK}`;
    const empty = (name: string): BuilderSheet => ({ name, rows: [["Cliente", "Nombre"]] });
    const first = fixture([
      { name: "Clientes", rows: [["Nombre"], [existing]] },
      empty("Subclientes"),
      { name: "Proyectos", rows: [["Nombre", "Cliente", "Estado"]] },
      { name: "Bloques", rows: [["Departamento", "Nombre"]] },
    ]);
    expect((await run([first.file, "--aplicar", "--sha256", first.sha])).exit).toBe(EXIT_CODES.ok);
    const beforeIds = await ownIds();
    const beforeAudit = await auditOf(allOwnIds(beforeIds));

    const second = fixture([
      { name: "Clientes", rows: [["Nombre"], [similar], [other]] },
      empty("Subclientes"),
      { name: "Proyectos", rows: [["Nombre", "Cliente", "Estado"]] },
      { name: "Bloques", rows: [["Departamento", "Nombre"]] },
    ]);
    const dry = await run([second.file]);
    const applied = await run([second.file, "--aplicar", "--sha256", second.sha]);

    expect(applied.exit).toBe(EXIT_CODES.ok);
    expect(applied.stdout).toContain("Creados: 1 clientes");
    // Solo se creó el nuevo: el parecido no se crea ni se confirma automáticamente.
    expect(await ownNames("clients")).toEqual([existing, other].sort());
    expect(dry.stdout).toContain("1 omitidas");
    const afterIds = await ownIds();
    expect(afterIds.cliente.filter((id) => !beforeIds.cliente.includes(id))).toHaveLength(1);
    const afterAudit = await auditOf(allOwnIds(afterIds));
    expect(afterAudit).toHaveLength(beforeAudit.length + 1);
    for (const text of [dry.stdout, applied.stdout, applied.stderr]) {
      expect(text).not.toContain(MARK);
    }
  });
});

describe("importación contra PostgreSQL: celdas manipuladas (S3.8, S7)", () => {
  it("el texto que empieza por = y el invisible se guardan como texto (sin el invisible), con aviso y sin valores en el informe", async () => {
    const formula = `=2+2 ${MARK}`;
    const { file, sha } = fixture([
      {
        name: "Clientes",
        rows: [["Nombre"], [formula], [`Cliente${ZERO_WIDTH_SPACE} Con Invisible ${MARK}`]],
      },
      { name: "Subclientes", rows: [["Cliente", "Nombre"]] },
      { name: "Proyectos", rows: [["Nombre", "Cliente", "Estado"]] },
      { name: "Bloques", rows: [["Departamento", "Nombre"]] },
    ]);

    const dry = await run([file]);
    const applied = await run([file, "--aplicar", "--sha256", sha]);

    expect(applied.exit).toBe(EXIT_CODES.ok);
    expect(await ownNames("clients")).toEqual([formula, `Cliente Con Invisible ${MARK}`].sort());
    for (const text of [dry.stdout, applied.stdout]) {
      expect(text).toContain("FORMULA_AS_TEXT");
      expect(text).toContain("INVISIBLE_CHARS");
      expect(text).not.toContain(MARK);
      expect(text).not.toContain("=2+2");
      expect(text).not.toContain("Invisible");
    }
    // Ninguna fila de la base guarda el carácter invisible.
    const { rows } = await app.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM app.clients WHERE name ILIKE $1 AND name LIKE '%' || chr(8203) || '%'",
      [OWN],
    );
    expect(rows[0]?.n).toBe(0);
  });
});

describe("importación contra PostgreSQL: el rol de la aplicación no puede borrar (S4)", () => {
  it("borrar lo importado falla con 42501 y las filas siguen ahí", async () => {
    const { file, sha } = fixture(sheetsFor("borrar"));
    expect((await run([file, "--aplicar", "--sha256", sha])).exit).toBe(EXIT_CODES.ok);
    const ids = await ownIds();

    const failures: (string | undefined)[] = [];
    const tables = [
      ["blocks", ids.bloque],
      ["projects", ids.proyecto],
      ["subclients", ids.subcliente],
      ["clients", ids.cliente],
    ] as const;
    for (const [table, list] of tables) {
      const id = list[0] ?? "";
      failures.push(
        await app.query(`DELETE FROM app.${table} WHERE id = $1`, [id]).then(
          () => undefined,
          (error: unknown) => (error as { code?: string }).code,
        ),
      );
    }

    expect(failures).toEqual(["42501", "42501", "42501", "42501"]);
    expect(await ownIds()).toEqual(ids);
  });
});
