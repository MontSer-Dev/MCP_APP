// Parte 8, B1 (S2.1, S2.2, S3.1, S4; decisión L11): la imagen de producción. Comprueba en el Dockerfile y en
// el .dockerignore lo que pide el plan: multietapa, imágenes base fijadas por digest, usuario sin
// privilegios, arranque sin el Inspector y sin secretos dentro. Que se ejecute como usuario sin
// privilegios se comprueba además con `docker inspect` sobre la imagen construida.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (fichero: string) =>
  readFileSync(new URL(`../../${fichero}`, import.meta.url), "utf8");
const lineas = (texto: string) => texto.split(/\r?\n/).map((linea) => linea.trim());

const dockerfile = leer("Dockerfile");
// Solo las instrucciones, sin los comentarios (que explican, por ejemplo, por qué no hay --with-inspector).
const instrucciones = lineas(dockerfile)
  .filter((linea) => !linea.startsWith("#"))
  .join("\n");
const etapas = instrucciones.split(/^FROM /m).slice(1);
const final = etapas.at(-1) ?? "";
const ignorados = lineas(leer(".dockerignore")).filter(
  (linea) => linea !== "" && !linea.startsWith("#"),
);

const COMPILACION =
  "node:26.13.1-trixie-slim@sha256:e6bedef217677b276c591795e169840edd9096dbf13f29df8ef8d1856b8820bc";
const EJECUCION =
  "gcr.io/distroless/nodejs26-debian13:nonroot@sha256:a84242e747fbb5aaaa0180c273b6f7130ca34b3300082192ef58eea96089eb3c";

describe("B1: Dockerfile de producción", () => {
  it("es multietapa y cada imagen base está fijada por digest", () => {
    expect(etapas.length).toBeGreaterThanOrEqual(2);
    for (const etapa of etapas) {
      expect(etapa.split(/\s/)[0]).toMatch(/@sha256:[0-9a-f]{64}$/);
    }
  });

  it("compila en node 26.13.1 y se ejecuta en distroless sin privilegios", () => {
    expect(instrucciones).toContain(`FROM ${COMPILACION} AS build`);
    expect(final.startsWith(`${EJECUCION} AS runtime`)).toBe(true);
  });

  // Parte 11 (decisión del responsable): `--ignore-scripts` en las dos instalaciones. El único paquete del
  // lockfile con script de instalación es `fsevents`, exclusivo de macOS; ninguna dependencia de Linux lo
  // necesita, y así un paquete comprometido no ejecuta código al construir la imagen.
  it("instala con npm ci sin ejecutar scripts, y en la imagen final solo las dependencias de producción", () => {
    expect(instrucciones).toMatch(/^RUN npm ci --ignore-scripts$/m);
    expect(instrucciones).toMatch(/^RUN npm ci --omit=dev --ignore-scripts$/m);
    expect(final).toContain("COPY --from=deps /app/node_modules ./node_modules");
  });

  // Parte 8, C2 (L17): el JS y el CSS del widget van dentro del HTML del recurso MCP. Así el iframe del host
  // no los pide a otro origen y no hace falta abrir CORS (L13: hoy salen sin Access-Control-Allow-Origin).
  it("compila el widget en línea, y el script build hace lo mismo", () => {
    expect(instrucciones).toMatch(/npx mcp-use build --inline$/m);
    const paquete = JSON.parse(leer("package.json")) as { scripts: Record<string, string> };
    expect(paquete.scripts.build).toBe("mcp-use build --inline");
  });

  it("la etapa final declara un usuario sin privilegios", () => {
    expect(final).toMatch(/^USER 65532:65532$/m);
  });

  // La imagen nonroot ya entra como 65532, y WORKDIR crea la carpeta con el usuario activo: sin pasar antes a
  // root, el proceso podría modificar el código de la aplicación (encontrado al inspeccionar la imagen, L12).
  it("crea la carpeta de la aplicación como root y solo después pasa al usuario sin privilegios", () => {
    const orden = ["USER 0:0", "WORKDIR /app", "USER 65532:65532"].map((linea) =>
      final.indexOf(`\n${linea}\n`),
    );

    expect(orden.every((posicion) => posicion > 0)).toBe(true);
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
  });

  it("arranca con mcp-use start, en producción, sin Inspector ni telemetría", () => {
    expect(final).toMatch(/^CMD \["node_modules\/@mcp-use\/cli\/dist\/bin\.js", "start"\]$/m);
    expect(instrucciones).not.toContain("--with-inspector");
    expect(final).toContain("NODE_ENV=production");
    expect(final).toContain("MCP_USE_ANONYMIZED_TELEMETRY=false");
  });

  it("tiene healthcheck en forma exec (la imagen no tiene shell)", () => {
    expect(final).toMatch(/^HEALTHCHECK .*CMD \["\/nodejs\/bin\/node", "src\/healthcheck\.ts"\]$/m);
  });

  it("no guarda secretos ni copia ficheros .env", () => {
    expect(instrucciones).not.toMatch(/PASSWORD|SECRET|TOKEN|PRIVATE_KEY/i);
    expect(instrucciones).not.toMatch(/^COPY[^\n]*\.env/m);
  });
});

describe("B1: .dockerignore", () => {
  it.each([
    ".env",
    ".env.*",
    "**/.env",
    "**/.env.*",
    "test",
    "node_modules",
    ".git",
    ".mcp-use",
    ".devcontainer",
    ".bundles",
    // Parte 11: un Excel de Administración que acabe dentro de la carpeta del repositorio no debe entrar en
    // el contexto de construcción de la imagen (`**/` cubre también las subcarpetas).
    "**/*.xlsx",
    "**/*.xlsm",
  ])("excluye %s", (patron) => {
    expect(ignorados).toContain(patron);
  });
});
