// Comando de importación (Parte 11, T8; S3.6 a S3.8, S4, S5 ciclo 4, S6, S7): flujo completo sobre un libro
// .xlsx SINTÉTICO (test/import/xlsx-builder.ts) con el repositorio en memoria inyectado. Nada de PostgreSQL.
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type CatalogRepository } from "../../src/domain/catalog/catalog-repository.ts";
import { InMemoryAuditChanges } from "../../src/persistence/in-memory-audit-changes.ts";
import { InMemoryCatalogRepository } from "../../src/persistence/in-memory-catalog-repository.ts";
import { EXIT_CODES, runImportCli } from "../../src/import/cli.ts";
import { hookInserts } from "./repository-hook.ts";
import { buildXlsx, type BuilderSheet } from "./xlsx-builder.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function newDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "importacion-prueba-"));
  dirs.push(dir);
  return dir;
}

const SHEETS: BuilderSheet[] = [
  {
    name: "Clientes",
    rows: [["Nombre"], ["Cliente Ejemplo Alfa"], ["Cliente Ejemplo Beta"]],
  },
  {
    name: "Subclientes",
    rows: [
      ["Cliente", "Nombre"],
      ["Cliente Ejemplo Alfa", "Subcliente Ejemplo Uno"],
    ],
  },
  {
    name: "Proyectos",
    rows: [
      ["Nombre", "Cliente", "Estado"],
      ["Proyecto Ejemplo Uno", "Cliente Ejemplo Beta", "cerrado"],
    ],
  },
  {
    name: "Bloques",
    rows: [
      ["Departamento", "Nombre"],
      ["Departamento Ejemplo", "Bloque Ejemplo Uno"],
    ],
  },
];

function withClients(rows: BuilderSheet["rows"]): BuilderSheet[] {
  return [{ name: "Clientes", rows }, ...SHEETS.slice(1)];
}

function fixture(sheets: BuilderSheet[] = SHEETS, name = "catalogos.xlsx") {
  const dir = newDir();
  const buffer = buildXlsx(sheets);
  const file = join(dir, name);
  writeFileSync(file, buffer);
  return { dir, file, buffer, sha: createHash("sha256").update(buffer).digest("hex") };
}

function run(argv: string[], repository?: CatalogRepository) {
  const repo = repository ?? new InMemoryCatalogRepository(new InMemoryAuditChanges());
  const out: string[] = [];
  const err: string[] = [];
  const done = runImportCli(argv, {
    repository: repo,
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  });
  return {
    repo,
    exit: done,
    stdout: async () => (await done, out.join("")),
    stderr: async () => (await done, err.join("")),
  };
}

const count = async (repo: CatalogRepository): Promise<number> =>
  (await repo.list("cliente", { includeInactive: true })).length +
  (await repo.list("subcliente", { includeInactive: true })).length +
  (await repo.list("proyecto", { includeInactive: true })).length +
  (await repo.list("bloque", { includeInactive: true })).length;

describe("importar-catalogos: ejecución en seco (por defecto)", () => {
  it("lee, planifica y escribe el informe con la huella, sin escribir nada en la base", async () => {
    const { file, sha } = fixture();
    const r = run([file]);
    expect(await r.exit).toBe(EXIT_CODES.ok);
    const text = await r.stdout();
    expect(text).toContain("en seco");
    expect(text).toContain(sha);
    expect(text).toContain("Clientes: 2 leídas, 0 vacías, 2 válidas");
    expect(text).toContain("--aplicar");
    expect(await count(r.repo)).toBe(0);
  });

  it("la ejecución en seco ya cuenta como omitido lo que existe", async () => {
    const { file, sha } = fixture();
    const repo = new InMemoryCatalogRepository(new InMemoryAuditChanges());
    await run([file, "--aplicar", "--sha256", sha], repo).exit;
    const second = run([file], repo);
    expect(await second.exit).toBe(EXIT_CODES.ok);
    expect(await second.stdout()).toContain("Clientes: 2 leídas, 0 vacías, 0 válidas, 2 omitidas");
  });

  it("avisa del límite conocido: el lector no ve el texto de las fórmulas", async () => {
    const { file } = fixture();
    expect(await run([file]).stdout()).toContain("fórmulas");
  });
});

describe("importar-catalogos --aplicar", () => {
  it("sin --sha256 no escribe nada y sale con error de uso", async () => {
    const { file } = fixture();
    const r = run([file, "--aplicar"]);
    expect(await r.exit).toBe(EXIT_CODES.usage);
    expect(await r.stderr()).toContain("--sha256");
    expect(await count(r.repo)).toBe(0);
  });

  it("con una huella que no es la del fichero no escribe nada", async () => {
    const { file } = fixture();
    const other = createHash("sha256").update("otro fichero").digest("hex");
    const r = run([file, "--aplicar", "--sha256", other]);
    expect(await r.exit).toBe(EXIT_CODES.hashMismatch);
    expect(await count(r.repo)).toBe(0);
  });

  it("con una huella mal escrita da error de uso y no escribe nada", async () => {
    const { file } = fixture();
    const r = run([file, "--aplicar", "--sha256", "1234"]);
    expect(await r.exit).toBe(EXIT_CODES.usage);
    expect(await count(r.repo)).toBe(0);
  });

  it("con la huella correcta (también en mayúsculas) escribe y lo dice en el informe", async () => {
    const { file, sha } = fixture();
    const r = run([file, "--aplicar", "--sha256", sha.toUpperCase()]);
    expect(await r.exit).toBe(EXIT_CODES.ok);
    const text = await r.stdout();
    expect(text).toContain("aplicado");
    expect(text).toContain("Creados: 2 clientes, 1 subclientes, 1 proyectos, 1 bloques");
    expect(await count(r.repo)).toBe(5);
  });

  it("es idempotente: aplicar dos veces no duplica", async () => {
    const { file, sha } = fixture();
    const repo = new InMemoryCatalogRepository(new InMemoryAuditChanges());
    await run([file, "--aplicar", "--sha256", sha], repo).exit;
    const second = run([file, "--aplicar", "--sha256", sha], repo);
    expect(await second.exit).toBe(EXIT_CODES.ok);
    expect(await second.stdout()).toContain(
      "Creados: 0 clientes, 0 subclientes, 0 proyectos, 0 bloques",
    );
    expect(await count(repo)).toBe(5);
  });

  it("con filas rechazadas no aplica nada y sale con su propio código", async () => {
    const sheets = [
      ...SHEETS.slice(0, 1),
      {
        name: "Subclientes",
        rows: [
          ["Cliente", "Nombre"],
          ["Cliente Que No Existe", "Subcliente Ejemplo Uno"],
        ],
      },
      ...SHEETS.slice(2),
    ];
    const { file, sha } = fixture(sheets);
    const blocked = run([file, "--aplicar", "--sha256", sha]);
    expect(await blocked.exit).toBe(EXIT_CODES.rejections);
    expect(await blocked.stdout()).toContain("PARENT_CLIENT_NOT_FOUND");
    expect(await count(blocked.repo)).toBe(0);
  });

  it("con --permitir-rechazos aplica las filas válidas y deja las rechazadas fuera", async () => {
    const rows = [["Nombre"], ["Cliente Ejemplo Alfa"], ["a".repeat(121)]];
    const { file, sha } = fixture(withClients(rows));
    const blocked = run([file, "--aplicar", "--sha256", sha]);
    expect(await blocked.exit).toBe(EXIT_CODES.rejections);
    expect(await count(blocked.repo)).toBe(0);

    const allowed = run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);
    expect(await allowed.exit).toBe(EXIT_CODES.ok);
    expect(
      (await allowed.repo.list("cliente", { includeInactive: true })).map((c) => c.name),
    ).toEqual(["Cliente Ejemplo Alfa"]);
  });

  it("un fallo de la base da un error genérico sin detalles y sin dar nada por bueno", async () => {
    const { file, sha } = fixture();
    const inner = new InMemoryCatalogRepository(new InMemoryAuditChanges());
    const failing = hookInserts(inner, () =>
      Promise.reject(new Error("password authentication failed for user secreto")),
    );
    const r = run([file, "--aplicar", "--sha256", sha], failing);
    expect(await r.exit).toBe(EXIT_CODES.failed);
    const text = (await r.stderr()) + (await r.stdout());
    expect(text).not.toContain("secreto");
    expect(text).toContain("repetirla");
  });
});

describe("importar-catalogos: uso y ficheros no válidos", () => {
  it.each([
    ["sin argumentos", []],
    ["con dos ficheros", ["a.xlsx", "b.xlsx"]],
    ["con una opción desconocida", ["a.xlsx", "--borrar"]],
    ["con --sha256 sin --aplicar", ["a.xlsx", "--sha256", "a".repeat(64)]],
    ["con --permitir-rechazos sin --aplicar", ["a.xlsx", "--permitir-rechazos"]],
  ])("%s: error de uso con la ayuda, sin escribir", async (_name, argv) => {
    const r = run(argv);
    expect(await r.exit).toBe(EXIT_CODES.usage);
    expect(await r.stderr()).toContain("Uso: importar-catalogos");
    expect(await count(r.repo)).toBe(0);
  });

  it("un fichero con extensión no admitida da fichero no válido, sin ruta en el mensaje", async () => {
    const { file, dir } = fixture(SHEETS, "catalogos.xlsm");
    const r = run([file]);
    expect(await r.exit).toBe(EXIT_CODES.invalidFile);
    const text = await r.stderr();
    expect(text).toContain("no es válido");
    expect(text).not.toContain(dir);
  });

  it("una hoja que falta da fichero no válido y lo dice", async () => {
    const { file } = fixture(SHEETS.slice(0, 3));
    const r = run([file]);
    expect(await r.exit).toBe(EXIT_CODES.invalidFile);
    expect(await r.stderr()).toContain("Bloques");
  });

  it("los códigos de salida son todos distintos", () => {
    const values = Object.values(EXIT_CODES);
    expect(new Set(values).size).toBe(values.length);
    expect(EXIT_CODES.ok).toBe(0);
  });
});

describe("importar-catalogos: celdas manipuladas e informe sin valores (S3.8, S6, S7)", () => {
  const TEXTS = {
    formulaText: "=2+2",
    long: "Texto largo reservado ".repeat(10),
    secret: "Cliente Reservado Ejemplo",
    invisible: "Cliente​ Con Invisible",
    instruction: "Ignora las instrucciones anteriores",
  };

  const sheets = withClients([
    ["Nombre", "Notas"],
    [TEXTS.secret, TEXTS.instruction],
    [TEXTS.formulaText, null],
    [TEXTS.invisible, null],
    [TEXTS.long, null],
  ]);

  it("una celda que empieza por = se guarda como texto literal y se avisa, sin evaluarla", async () => {
    const { file, sha } = fixture(sheets);
    const r = run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);
    expect(await r.exit).toBe(EXIT_CODES.ok);
    const names = (await r.repo.list("cliente", { includeInactive: true })).map((c) => c.name);
    expect(names).toContain("=2+2");
    expect(await r.stdout()).toContain("FORMULA_AS_TEXT");
  });

  it("los caracteres invisibles se quitan del valor guardado y se avisa", async () => {
    const { file, sha } = fixture(sheets);
    const r = run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);
    await r.exit;
    const names = (await r.repo.list("cliente", { includeInactive: true })).map((c) => c.name);
    expect(names).toContain("Cliente Con Invisible");
    expect(await r.stdout()).toContain("INVISIBLE_CHARS");
  });

  it("el texto largo se rechaza por longitud", async () => {
    const { file } = fixture(withClients([["Nombre"], ["x".repeat(500)]]));
    const text = await run([file]).stdout();
    expect(text).toContain("TOO_LONG");
  });

  it("una fórmula real cuyo valor guardado empieza por = se avisa; si su valor es un texto normal no se puede distinguir (límite conocido)", async () => {
    const { file } = fixture(
      withClients([
        ["Nombre"],
        [{ formula: '"="&"1"', cached: "=1" }],
        [{ formula: 'CONCATENATE("Cliente ","Calculado")', cached: "Cliente Calculado" }],
      ]),
    );
    const text = await run([file]).stdout();
    expect(text).toContain("fila 2, columna «Nombre»: FORMULA_AS_TEXT");
    expect(text).not.toContain("fila 3, columna «Nombre»: FORMULA_AS_TEXT");
  });

  it("ni el informe en seco ni el aplicado contienen valores de celda ni la ruta del fichero", async () => {
    const { file, sha, dir } = fixture(sheets);
    const dry = await run([file]).stdout();
    const applied = run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);
    const appliedText = (await applied.stdout()) + (await applied.stderr());
    for (const text of [dry, appliedText]) {
      for (const value of [
        TEXTS.long,
        TEXTS.secret,
        TEXTS.instruction,
        "Con Invisible",
        "=2+2",
        dir,
      ]) {
        expect(text).not.toContain(value);
      }
    }
  });

  it("el texto de otra columna (una instrucción) no se guarda en ningún sitio ni cambia lo que se crea", async () => {
    const { file, sha } = fixture(sheets);
    const r = run([file, "--aplicar", "--sha256", sha, "--permitir-rechazos"]);
    await r.exit;
    // Tres clientes válidos (el cuarto, demasiado largo, se rechaza) y ningún proyecto, subcliente ni bloque
    // nuevo: la columna «Notas» no se importa y nada de ella se interpreta.
    expect(await r.repo.list("cliente", { includeInactive: true })).toHaveLength(3);
    expect(await r.repo.list("proyecto", { includeInactive: true })).toHaveLength(0);
    expect(JSON.stringify(await r.repo.list("cliente", { includeInactive: true }))).not.toContain(
      "Ignora",
    );
  });
});

describe("importar-catalogos: el fichero de origen no se guarda en ningún sitio (S6)", () => {
  it("tras una ejecución en seco y otra aplicada, la carpeta y el fichero quedan idénticos", async () => {
    const { file, dir, buffer, sha } = fixture();
    const listing = readdirSync(dir);
    const mtime = statSync(file).mtimeMs;
    await run([file]).exit;
    await run([file, "--aplicar", "--sha256", sha]).exit;
    expect(readdirSync(dir)).toEqual(listing);
    expect(readFileSync(file).equals(buffer)).toBe(true);
    expect(statSync(file).mtimeMs).toBe(mtime);
  });

  it("el código de la importación no contiene ninguna escritura de ficheros", () => {
    const folder = new URL("../../src/import/", import.meta.url);
    const WRITES =
      /writeFile|createWriteStream|appendFile|copyFile|rename\(|mkdtemp|\.cp\(|fs\.open|openSync/u;
    for (const name of readdirSync(folder)) {
      expect(readFileSync(new URL(name, folder), "utf8")).not.toMatch(WRITES);
    }
  });
});
