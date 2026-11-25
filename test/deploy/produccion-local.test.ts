// Parte 8, C1 (S2.4, S2.5, S3.3, S4, S6; decisión L17): producción en el equipo local, en `deploy/`.
// - Solo Caddy es accesible desde fuera (y solo desde el propio equipo); la aplicación, la base y Keycloak
//   viven en una red interna. HTTPS en https://localhost; Keycloak en /auth, con su consola bloqueada.
// - Todos los servicios sin privilegios: sistema de ficheros de solo lectura, sin capacidades del kernel y
//   sin poder ganar privilegios; imágenes fijadas por digest.
// - Los secretos llegan por variables desde un fichero fuera del repositorio, que genera un script.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const leer = (fichero: string) =>
  readFileSync(new URL(`../../${fichero}`, import.meta.url), "utf8");
const compose = leer("deploy/docker-compose.yml");
const caddyfile = leer("deploy/Caddyfile");
const realm = JSON.parse(leer("deploy/keycloak/realm-mcp-app.json")) as {
  realm: string;
  clients: { clientId: string; redirectUris: string[]; publicClient: boolean }[];
};
const roles = leer("deploy/postgres/init/01-roles.sh");

// Bloque de un servicio: desde «  nombre:» hasta el siguiente servicio o sección de primer nivel.
function servicio(nombre: string): string {
  const inicio = compose.indexOf(`\n  ${nombre}:\n`);
  if (inicio === -1) return "";
  const resto = compose.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n|\n[a-z]/);
  return fin === -1 ? resto : resto.slice(0, fin + 1);
}
const SERVICIOS = ["caddy", "app", "migrate", "db", "keycloak"];

describe("C1: compose de producción local", () => {
  it.each(SERVICIOS)("existe el servicio %s", (nombre) => {
    expect(servicio(nombre)).not.toBe("");
  });

  it("solo Caddy publica puertos, y solo en el propio equipo (80 y 443)", () => {
    for (const nombre of SERVICIOS.filter((n) => n !== "caddy")) {
      expect(servicio(nombre)).not.toMatch(/\n {4}ports:/);
    }
    const caddy = servicio("caddy");
    expect(caddy).toContain('- "127.0.0.1:80:80"');
    expect(caddy).toContain('- "127.0.0.1:443:443"');
  });

  it("la aplicación, la base y Keycloak solo están en la red interna", () => {
    expect(compose).toMatch(/\n {2}interna:\n {4}internal: true/);
    for (const nombre of ["app", "migrate", "db", "keycloak"]) {
      expect(servicio(nombre)).toMatch(/networks:\n {6}- interna\n/);
      expect(servicio(nombre)).not.toContain("- borde");
    }
    expect(servicio("caddy")).toContain("- borde");
    expect(servicio("caddy")).toContain("- interna");
  });

  it.each(SERVICIOS)(
    "%s no tiene privilegios: solo lectura, sin capacidades ni escalada",
    (nombre) => {
      const bloque = servicio(nombre);
      expect(bloque).toContain("read_only: true");
      expect(bloque).toMatch(/cap_drop:\n {6}- ALL/);
      expect(bloque).toContain("- no-new-privileges:true");
      expect(bloque).not.toContain("cap_add");
      expect(bloque).not.toMatch(/^\s+privileged: true/m);
    },
  );

  it("todas las imágenes de terceros están fijadas por digest", () => {
    const imagenes = [...compose.matchAll(/\n {4}image: (\S+)/g)].map((m) => m[1] ?? "");
    expect(imagenes.length).toBeGreaterThanOrEqual(3);
    for (const imagen of imagenes) {
      if (imagen.startsWith("mcp-app:")) continue; // la nuestra se construye con el Dockerfile
      expect(imagen).toMatch(/@sha256:[0-9a-f]{64}$/);
    }
  });

  it("no contiene secretos: solo referencias a variables", () => {
    // Toda clave *PASSWORD de YAML toma su valor de una variable ${...}, nunca de un literal.
    expect(compose).not.toMatch(/^\s+[A-Z_]*PASSWORD:\s*(?!\$\{)\S/m);
    expect(compose).toMatch(/APP_DB_PASSWORD: \$\{APP_DB_PASSWORD:\?/);
  });

  it("la aplicación espera a las migraciones, que usan su propio rol", () => {
    expect(servicio("app")).toMatch(/migrate:\n {8}condition: service_completed_successfully/);
    expect(servicio("migrate")).toContain('command: ["src/persistence/migrate-cli.ts"]');
    expect(servicio("migrate")).toContain("MIGRATOR_DB_USER:");
    expect(servicio("migrate")).not.toContain("APP_DB_PASSWORD");
    expect(servicio("app")).not.toContain("MIGRATOR_DB_PASSWORD");
  });

  it("la aplicación arranca en producción con PostgreSQL y https", () => {
    const app = servicio("app");
    expect(app).toContain("PERSISTENCE: postgres");
    expect(app).toContain("OAUTH_ISSUER: https://localhost/auth/realms/mcp-app");
    expect(app).toContain("MCP_RESOURCE_URL: https://localhost/mcp");
    expect(app).toContain("MCP_URL: https://localhost\n");
    expect(app).toContain("ALLOWED_ORIGINS: https://localhost");
  });

  it("la base pide contraseña scram también por el socket local: sin trust fuera de desarrollo", () => {
    const db = servicio("db");
    expect(db).toContain("POSTGRES_HOST_AUTH_METHOD: scram-sha-256");
    expect(db).toMatch(/POSTGRES_INITDB_ARGS: .*--auth-host=scram-sha-256/);
    expect(db).toMatch(/POSTGRES_INITDB_ARGS: .*--auth-local=scram-sha-256/);
    const configuracion = compose.split("\n").filter((linea) => !/^\s*#/.test(linea));
    expect(configuracion.join("\n")).not.toMatch(/\btrust\b/);
  });

  it("Keycloak arranca en modo producción detrás del proxy, en /auth", () => {
    const keycloak = servicio("keycloak");
    expect(keycloak).toMatch(/- start\n/);
    expect(keycloak).not.toContain("start-dev");
    expect(keycloak).toContain("--hostname=https://localhost/auth");
    expect(keycloak).toContain("--http-relative-path=/auth");
    expect(keycloak).toContain("--proxy-headers=xforwarded");
  });
});

describe("C1: Caddyfile", () => {
  it("sirve https://localhost con su propia autoridad y sin API de administración", () => {
    expect(caddyfile).toMatch(/^\s*admin off$/m);
    expect(caddyfile).toMatch(/^\s*local_certs$/m);
    expect(caddyfile).toMatch(/^localhost \{$/m);
  });

  it("da el certificado de localhost a los clientes que no envían SNI (Java, y por tanto ZAP)", () => {
    expect(caddyfile).toMatch(/^\s*default_sni localhost$/m);
  });

  it("bloquea la consola de administración de Keycloak y el realm master", () => {
    expect(caddyfile).toContain("/auth/admin*");
    expect(caddyfile).toContain("/auth/realms/master*");
    expect(caddyfile).toMatch(/respond @bloqueado 403/);
  });

  // Caddy reordena las directivas por su orden interno (handle va antes que respond), y entonces el bloqueo
  // no se aplicaba: la consola respondía 200 desde fuera (encontrado al levantar el stack, L20). Dentro de
  // `route` el orden es el escrito: primero el bloqueo, después el reparto.
  it("aplica el bloqueo antes de repartir, dentro de un bloque route", () => {
    const route = caddyfile.slice(caddyfile.indexOf("route {"));
    expect(caddyfile).toContain("route {");
    expect(route.indexOf("respond @bloqueado 403")).toBeGreaterThan(0);
    expect(route.indexOf("respond @bloqueado 403")).toBeLessThan(route.indexOf("reverse_proxy"));
  });

  it("envía /auth a Keycloak y el servidor MCP a la aplicación", () => {
    expect(caddyfile).toMatch(/handle \/auth\/\* \{\s*reverse_proxy keycloak:8080/);
    expect(caddyfile).toMatch(/reverse_proxy app:3000/);
  });
});

describe("C1: realm de producción", () => {
  const cliente = realm.clients.find((c) => c.clientId === "mcp-app-cliente");

  it("es un realm propio, distinto del de desarrollo", () => {
    expect(realm.realm).toBe("mcp-app");
  });

  it("el cliente es público y solo admite la vuelta de mcp-remote", () => {
    expect(cliente?.publicClient).toBe(true);
    expect(cliente?.redirectUris).toEqual(["http://127.0.0.1:3335/oauth/callback"]);
  });

  it("los tokens son para el recurso de producción", () => {
    const texto = leer("deploy/keycloak/realm-mcp-app.json");
    expect(texto).toContain('"included.custom.audience": "https://localhost/mcp"');
    expect(texto).not.toContain("http://localhost:3000");
  });
});

describe("C1: roles de la base de producción (ADR-002)", () => {
  it("cuatro roles distintos y el de migraciones es dueño del esquema app", () => {
    for (const variable of [
      "APP_DB_USER",
      "IDENTITY_DB_USER",
      "MIGRATOR_DB_USER",
      "KEYCLOAK_DB_USER",
    ]) {
      expect(roles).toContain(`\${${variable}:?`);
    }
    expect(roles).toContain('CREATE SCHEMA app AUTHORIZATION :"migrator_user";');
    expect(roles).toContain('CREATE SCHEMA identity AUTHORIZATION :"identity_user";');
  });

  it("la aplicación solo lee, inserta y actualiza (sin DELETE)", () => {
    expect(roles).toMatch(
      /ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator_user" IN SCHEMA app\s+GRANT SELECT, INSERT, UPDATE ON TABLES TO :"app_user";/,
    );
    expect(roles).not.toMatch(/GRANT[^;]*DELETE[^;]*app_user/);
  });

  it("las contraseñas no van en la línea de comandos de psql (se verían con ps): las lee con \\getenv", () => {
    for (const rol of ["app", "identity", "migrator", "keycloak"]) {
      const variable = `${rol.toUpperCase()}_DB_PASSWORD`;
      expect(roles).not.toMatch(new RegExp(`-v \\w+="\\$${variable}"`));
      expect(roles).toContain(`\\getenv ${rol}_password ${variable}`);
      expect(roles).toContain(`PASSWORD :'${rol}_password'`);
    }
  });
});

describe("C1: generador de secretos de producción", () => {
  const SCRIPT = "scripts/deploy/generar-env-produccion.sh";
  let carpeta: string | undefined;

  afterEach(() => {
    if (carpeta !== undefined) rmSync(carpeta, { recursive: true, force: true });
    carpeta = undefined;
  });

  it("crea el fichero fuera del repositorio, con permisos 600 y sin mostrar valores", () => {
    carpeta = mkdtempSync(join(tmpdir(), "env-produccion-"));
    const destino = join(carpeta, ".env.produccion");

    const salida = execFileSync("bash", [SCRIPT, destino], { encoding: "utf8" });

    const contenido = readFileSync(destino, "utf8");
    for (const variable of [
      "POSTGRES_PASSWORD",
      "APP_DB_PASSWORD",
      "IDENTITY_DB_PASSWORD",
      "MIGRATOR_DB_PASSWORD",
      "KEYCLOAK_DB_PASSWORD",
      "KC_BOOTSTRAP_ADMIN_PASSWORD",
      "PEPE_PASSWORD",
      "LUIS_PASSWORD",
    ]) {
      expect(contenido).toMatch(new RegExp(`^${variable}=[0-9a-f]{48}$`, "m"));
    }
    expect(statSync(destino).mode & 0o777).toBe(0o600);
    expect(salida).not.toMatch(/[0-9a-f]{48}/);
  });

  it("se niega a sobrescribir y a escribir dentro del repositorio", () => {
    carpeta = mkdtempSync(join(tmpdir(), "env-produccion-"));
    const destino = join(carpeta, ".env.produccion");
    execFileSync("bash", [SCRIPT, destino]);

    const antes = readFileSync(destino, "utf8");
    const otraVez = spawnSync("bash", [SCRIPT, destino], { encoding: "utf8" });
    expect(otraVez.status).not.toBe(0);
    expect(otraVez.stderr).toContain("Me niego a sobrescribir");
    expect(readFileSync(destino, "utf8")).toBe(antes);

    const dentro = spawnSync("bash", [SCRIPT, "deploy/.env.produccion"], { encoding: "utf8" });
    expect(dentro.status).not.toBe(0);
    expect(dentro.stderr).toContain("Me niego a escribir secretos dentro del repositorio");
    expect(existsSync("deploy/.env.produccion")).toBe(false);
  });

  it("al negarse no deja carpetas creadas dentro del repositorio", () => {
    const resultado = spawnSync("bash", [SCRIPT, "deploy/carpeta-nueva/.env.produccion"], {
      encoding: "utf8",
    });
    expect(resultado.status).not.toBe(0);
    expect(resultado.stderr).toContain("Me niego a escribir secretos dentro del repositorio");
    expect(existsSync("deploy/carpeta-nueva")).toBe(false);
  });

  it("reconoce el repositorio aunque la ruta cambie las mayúsculas (Windows no las distingue)", () => {
    // En NTFS, C:\DEV_SPEC\... es la misma carpeta que C:\dev_spec\...: la comparación no puede distinguirlas.
    const raiz = execFileSync("pwd", ["-P"], { encoding: "utf8" }).trim();
    const otraCaja = raiz.replace(/[a-z]/g, (letra) => letra.toUpperCase());
    const resultado = spawnSync("bash", [SCRIPT, `${otraCaja}/carpeta-nueva/.env.produccion`], {
      encoding: "utf8",
    });
    expect(resultado.status).not.toBe(0);
    expect(resultado.stderr).toContain("Me niego a escribir secretos dentro del repositorio");
  });

  it("se niega a escribir a través de un enlace simbólico, aunque apunte a un fichero que no existe", () => {
    carpeta = mkdtempSync(join(tmpdir(), "env-produccion-"));
    const enlace = join(carpeta, ".env.produccion");
    symlinkSync(join(carpeta, "no-existe"), enlace);
    const resultado = spawnSync("bash", [SCRIPT, enlace], { encoding: "utf8" });
    expect(resultado.status).not.toBe(0);
    expect(resultado.stderr).toContain("Me niego a sobrescribir");
    expect(existsSync(join(carpeta, "no-existe"))).toBe(false);
  });
});

// Parte 8, C3 (S2.7, S3.5, S5, S7 ALIAS-007 y PRIV-002; L17): copias cifradas con la clave pública y
// restauración comprobada en una base aparte. Los servicios de operaciones no arrancan con `up`.
describe("C3: copias cifradas y restauración", () => {
  const copia = leer("deploy/copias/copia.sh");
  const restaurar = leer("deploy/copias/restaurar.sh");
  const claves = leer("deploy/copias/generar-claves.sh");

  it.each(["copia", "restaurar", "claves"])(
    "%s es una operación a mano (perfil operaciones) y sin privilegios",
    (nombre) => {
      const bloque = servicio(nombre);
      expect(bloque).toContain("profiles: [operaciones]");
      expect(bloque).toContain("read_only: true");
      expect(bloque).toMatch(/cap_drop:\n {6}- ALL/);
      expect(bloque).toContain("- no-new-privileges:true");
      expect(bloque).not.toContain("ports:");
    },
  );

  it("la copia solo tiene la clave pública; la privada solo se monta para restaurar", () => {
    expect(servicio("copia")).toContain("/claves/copias-publica.asc:ro");
    expect(servicio("copia")).not.toContain("clave-privada");
    expect(servicio("restaurar")).toMatch(/:\/clave-privada:ro/);
  });

  it("las claves se generan sin red", () => {
    expect(servicio("claves")).toContain("network_mode: none");
  });

  it("cifra con la clave pública (nunca con una contraseña guardada) y deja un resumen SHA-256", () => {
    expect(copia).toContain('--recipient-file "$clave"');
    expect(copia).toContain("--encrypt");
    expect(copia).not.toMatch(/--symmetric|--passphrase/);
    expect(copia).toMatch(/sha256sum "\$fichero" > "\$fichero\.sha256"/);
  });

  it("copia las dos bases y conserva las 7 últimas de cada una", () => {
    expect(copia).toContain("for base in mcp_app keycloak; do");
    expect(copia).toContain('conservar="${COPIAS_CONSERVAR:-7}"');
  });

  it("no deja copias a medias: un fallo de pg_dump detiene la tubería y borra el parcial", () => {
    expect(copia).toContain("set -euo pipefail");
    expect(copia).toContain("trap limpiar EXIT");
  });

  it("restaura en una base aparte, comprueba el resumen y compara identidades y alias (ALIAS-007)", () => {
    expect(restaurar).toContain('sha256sum --check "$fichero.sha256"');
    expect(restaurar).toContain("restaurada=mcp_app_restaurada");
    expect(restaurar).not.toMatch(/pg_restore[^\n]*--dbname="?mcp_app"?\s/);
    expect(restaurar).toContain("FROM identity.identities");
    expect(restaurar).toContain("FROM app.users");
    expect(restaurar).toContain("deleted_at IS NOT NULL");
  });

  it("la clave privada queda protegida con frase de paso y no se sobrescribe", () => {
    expect(claves).toContain("--pinentry-mode loopback");
    expect(claves).not.toMatch(/--passphrase ""|--passphrase ''/);
    expect(claves).toContain("Me niego a sobrescribir");
  });
});
