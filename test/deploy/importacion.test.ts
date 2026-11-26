// Parte 11, T8 (S3.7, S4, S9): la importación de catálogos corre FUERA del servidor MCP, como una operación a mano
// del perfil `operaciones` de Docker: sin puertos, sin privilegios, con la carpeta de Windows del fichero en
// solo lectura y fuera del repositorio, y con el rol de la aplicación (nunca el de migraciones ni el de identidad).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (fichero: string) =>
  readFileSync(new URL(`../../${fichero}`, import.meta.url), "utf8");
const compose = leer("deploy/docker-compose.yml");

// Bloque de un servicio: desde «  nombre:» hasta el siguiente servicio o sección de primer nivel.
function servicio(nombre: string): string {
  const inicio = compose.indexOf(`\n  ${nombre}:\n`);
  if (inicio === -1) return "";
  const resto = compose.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n|\n[a-z]/);
  return fin === -1 ? resto : resto.slice(0, fin + 1);
}

describe("T8: servicio importar del perfil operaciones", () => {
  const importar = servicio("importar");

  it("existe y no arranca con `up` (perfil operaciones)", () => {
    expect(importar).not.toBe("");
    expect(importar).toContain("profiles: [operaciones]");
  });

  it("es una operación sin privilegios: usuario sin privilegios, sistema de ficheros de solo lectura, sin capacidades", () => {
    expect(importar).toContain('user: "65532:65532"');
    expect(importar).toContain("read_only: true");
    expect(importar).toMatch(/cap_drop:\n {6}- ALL/);
    expect(importar).toContain("- no-new-privileges:true");
  });

  it("no publica puertos y vive en la red interna", () => {
    expect(importar).not.toContain("ports:");
    expect(importar).toMatch(/networks:\n {6}- interna\n/);
  });

  it("usa la imagen de la aplicación, sin descargarla, y ejecuta el comando de importación con Node", () => {
    expect(importar).toContain("image: mcp-app:produccion");
    expect(importar).toContain("pull_policy: never");
    expect(importar).toContain('entrypoint: ["/nodejs/bin/node", "src/import/main.ts"]');
  });

  it("monta solo la carpeta del fichero, en solo lectura y fuera del repositorio", () => {
    const volumenes = [...importar.matchAll(/\n {6}- (\S+:\/\S+)/g)].map((m) => m[1]);
    expect(volumenes).toEqual(["${IMPORTAR_DIR:-C:/mcp-app-importar}:/importar:ro"]);
  });

  it("recibe solo el rol de la aplicación: ni el de migraciones, ni el de identidad, ni el de postgres", () => {
    expect(importar).toContain("APP_DB_USER: ${APP_DB_USER:?falta APP_DB_USER}");
    expect(importar).toContain("APP_DB_PASSWORD: ${APP_DB_PASSWORD:?falta APP_DB_PASSWORD}");
    expect(importar).not.toMatch(/MIGRATOR_|IDENTITY_|POSTGRES_PASSWORD|KEYCLOAK/);
  });

  it("espera a que la base esté sana, no se reinicia y no hereda la comprobación de salud del servidor", () => {
    expect(importar).toMatch(/depends_on:\n {6}db:\n {8}condition: service_healthy/);
    expect(importar).toContain('restart: "no"');
    expect(importar).toMatch(/healthcheck:\n {6}disable: true/);
  });

  it("la imagen de la aplicación contiene src/ (donde está el comando) y las dependencias de producción", () => {
    const dockerfile = leer("Dockerfile");
    expect(dockerfile).toContain("COPY src ./src");
    expect(dockerfile).toContain("npm ci --omit=dev");
    const dockerignore = leer(".dockerignore").split("\n");
    expect(dockerignore).not.toContain("src");
  });

  it("hay un script de npm para lanzar el comando fuera de Docker", () => {
    const paquete = JSON.parse(leer("package.json")) as { scripts: Record<string, string> };
    expect(paquete.scripts["importar:catalogos"]).toBe("node src/import/main.ts");
  });
});
