// Parte 9, A4 (S9; avisos de ZAP de docs/seguridad/zap-parte-09.md, sección 4, y huecos de
// docs/asvs-nivel1.md asignados a A4): endurecimiento del borde de la producción local.
// - Cabeceras de seguridad puestas por Caddy, para que cubran también las respuestas que mcp-use genera
//   antes de los middlewares de la aplicación (401, metadatos OAuth) y las páginas de Keycloak.
// - Host desconocido rechazado; límites de cliente en el borde y de recursos por contenedor; TLS explícito.
// - Realm: sin comodín en el cierre de sesión y con política de contraseñas.
// La comprobación en vivo (curl y ZAP contra el entorno de pruebas) está en el log de la parte (A4).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const sinComentarios = (texto: string) =>
  texto
    .split("\n")
    .filter((linea) => !/^\s*#/.test(linea))
    .join("\n");

const caddyfile = sinComentarios(leer("deploy/Caddyfile"));
const compose = leer("deploy/docker-compose.yml");
const realm = JSON.parse(leer("deploy/keycloak/realm-mcp-app.json")) as {
  passwordPolicy?: string;
  clients: { clientId: string; attributes: Record<string, string> }[];
};

// Bloque entre llaves que empieza en `cabecera` (cuenta llaves anidadas). "" si no existe.
function bloque(texto: string, cabecera: RegExp): string {
  const encontrado = cabecera.exec(texto);
  if (encontrado === null) return "";
  let profundidad = 0;
  for (let i = encontrado.index; i < texto.length; i++) {
    if (texto[i] === "{") profundidad++;
    if (texto[i] === "}" && --profundidad === 0) return texto.slice(encontrado.index, i + 1);
  }
  return "";
}
const globales = bloque(caddyfile, /^\{$/m);
const sitio = bloque(caddyfile, /^localhost \{$/m);
const cabecerasComunes = bloque(sitio, /^\s*header \{$/m);
const cabecerasApp = bloque(sitio, /^\s*header @app \{$/m);

// Bloque de un servicio del compose (mismo criterio que produccion-local.test.ts).
function servicio(nombre: string): string {
  const inicio = compose.indexOf(`\n  ${nombre}:\n`);
  if (inicio === -1) return "";
  const resto = compose.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n|\n[a-z]/);
  return fin === -1 ? resto : resto.slice(0, fin + 1);
}
// Tamaños de Docker (b, k, m, g) a bytes.
function bytes(valor: string): number {
  const partes = /^(\d+)([bkmg])$/.exec(valor);
  if (partes === null) return Number.NaN;
  const potencia = { b: 0, k: 1, m: 2, g: 3 }[partes[2] as "b" | "k" | "m" | "g"];
  return Number(partes[1]) * 1024 ** potencia;
}

describe("A4.1: HSTS en el borde", () => {
  it("Caddy envía HSTS de un año, sin includeSubDomains ni preload (localhost)", () => {
    expect(cabecerasComunes).toMatch(/^\s*Strict-Transport-Security "max-age=31536000"$/m);
    expect(caddyfile).not.toMatch(/includeSubDomains|preload/i);
  });

  it("las cabeceras comunes se aplican al final, sustituyendo las de Keycloak (que manda includeSubDomains)", () => {
    expect(cabecerasComunes).toMatch(/^\s*defer$/m);
  });
});

describe("A4.2: cabeceras de seguridad en el borde", () => {
  it("nosniff y Referrer-Policy en todas las respuestas, con los mismos valores que la aplicación", () => {
    const app = leer("src/http/cache-headers.ts");
    expect(app).toContain('c.header("X-Content-Type-Options", "nosniff")');
    expect(app).toContain('c.header("Referrer-Policy", "no-referrer")');
    expect(cabecerasComunes).toMatch(/^\s*X-Content-Type-Options nosniff$/m);
    expect(cabecerasComunes).toMatch(/^\s*Referrer-Policy no-referrer$/m);
  });

  it("Permissions-Policy niega las funciones del navegador que nadie usa", () => {
    const politica = /^\s*Permissions-Policy "([^"]+)"$/m.exec(cabecerasComunes)?.[1] ?? "";
    for (const funcion of ["camera", "microphone", "geolocation", "payment", "usb"]) {
      expect(politica).toContain(`${funcion}=()`);
    }
  });

  it("Cross-Origin-Resource-Policy same-origin en todas las respuestas", () => {
    expect(cabecerasComunes).toMatch(/^\s*Cross-Origin-Resource-Policy same-origin$/m);
  });

  it("COOP same-origin solo fuera de /auth: no rompe un inicio de sesión en ventana emergente", () => {
    expect(sitio).toMatch(/^\s*@app not path \/auth\/\*$/m);
    expect(cabecerasApp).toMatch(/^\s*Cross-Origin-Opener-Policy same-origin$/m);
    expect(cabecerasComunes).not.toContain("Cross-Origin-Opener-Policy");
  });

  it("CSP por defecto, la misma de la aplicación, en sus respuestas que no la traen (las previas de mcp-use)", () => {
    const csp = /const API_CSP = "([^"]+)"/.exec(leer("src/http/cache-headers.ts"))?.[1];
    expect(csp).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(cabecerasApp).toContain(`?Content-Security-Policy "${csp ?? ""}"`);
    expect(cabecerasApp).toMatch(/^\s*defer$/m);
  });

  it("sin Cross-Origin-Embedder-Policy (justificado en docs/configuracion.md)", () => {
    expect(caddyfile).not.toContain("Cross-Origin-Embedder-Policy");
    expect(leer("docs/configuracion.md")).toContain("Cross-Origin-Embedder-Policy");
  });
});

describe("A4.3: Host desconocido", () => {
  it("cualquier otro Host por HTTPS recibe 421 y no llega a Keycloak ni a la aplicación", () => {
    const resto = bloque(caddyfile, /^https:\/\/ \{$/m);
    expect(resto).toMatch(/^\s*respond 421$/m);
    expect(resto).not.toContain("reverse_proxy");
  });
});

describe("A4.4: límites de cliente en el borde y de recursos por contenedor", () => {
  it("tiempos máximos de lectura, escritura y conexión inactiva", () => {
    const tiempos = bloque(globales, /^\s*timeouts \{$/m);
    expect(tiempos).toMatch(/^\s*read_header 10s$/m);
    expect(tiempos).toMatch(/^\s*read_body 30s$/m);
    expect(tiempos).toMatch(/^\s*write 2m$/m);
    expect(tiempos).toMatch(/^\s*idle 5m$/m);
  });

  it("cabeceras de 16 KiB como máximo (valor por defecto de Caddy, escrito)", () => {
    expect(globales).toMatch(/^\s*max_header_size 16KiB$/m);
  });

  it("cuerpo de 128 KiB como máximo: por encima del límite de la aplicación y por debajo de los 4 MB de mcp-use", () => {
    const config = leer("src/config/server-config.ts");
    const limiteApp = Number(/MAX_BODY_BYTES: "(\d+)"/.exec(config)?.[1]);
    expect(limiteApp).toBe(65_536);
    expect(bloque(sitio, /^\s*request_body \{$/m)).toMatch(/^\s*max_size 128KiB$/m);
    expect(128 * 1024).toBeGreaterThan(limiteApp);
    expect(128 * 1024).toBeLessThan(4 * 1024 * 1024);
  });

  const LIMITES: [string, string, number][] = [
    ["caddy", "256m", 128],
    ["app", "512m", 64],
    ["migrate", "256m", 64],
    ["db", "512m", 256],
    ["keycloak", "2g", 512],
  ];
  it.each(LIMITES)(
    "%s tiene límite de memoria (%s, sin swap extra) y de procesos (%i)",
    (nombre, memoria, procesos) => {
      const bloqueServicio = servicio(nombre);
      expect(bloqueServicio).toContain(`\n    mem_limit: ${memoria}\n`);
      expect(bloqueServicio).toContain(`\n    memswap_limit: ${memoria}\n`);
      expect(bloqueServicio).toContain(`\n    pids_limit: ${String(procesos)}\n`);
    },
  );

  it("Keycloak tiene más memoria que el mínimo de su guía de dimensionado (1360 MB)", () => {
    const memoria = /\n {4}mem_limit: (\S+)\n/.exec(servicio("keycloak"))?.[1] ?? "";
    expect(bytes(memoria)).toBeGreaterThan(1360 * 1024 * 1024);
  });
});

describe("A4.5: TLS explícito", () => {
  const tls = bloque(sitio, /^\s*tls internal \{$/m);

  it("solo TLS 1.2 y 1.3", () => {
    expect(tls).toMatch(/^\s*protocols tls1\.2 tls1\.3$/m);
  });

  it("en TLS 1.2, solo suites ECDHE con cifrado autenticado (GCM o ChaCha20)", () => {
    const suites = /^\s*ciphers (.+)$/m.exec(tls)?.[1]?.split(/\s+/) ?? [];
    expect(suites).toHaveLength(6);
    for (const suite of suites) {
      expect(suite).toMatch(
        /^TLS_ECDHE_(ECDSA|RSA)_WITH_(AES_(128|256)_GCM_SHA(256|384)|CHACHA20_POLY1305_SHA256)$/,
      );
    }
  });
});

describe("A4.6 y A4.7: realm de producción", () => {
  const cliente = realm.clients.find((c) => c.clientId === "mcp-app-cliente");

  // Keycloak: «A value of '+' or an empty field uses the list of valid redirect URIs. A value of '-' does
  // not allow any post logout redirect URIs» (ayuda de la consola, messages_en.properties). Sin el atributo,
  // la importación pone '+', y la vuelta de mcp-remote pasaría a ser un destino válido tras cerrar sesión.
  it("ninguna URL de vuelta tras cerrar sesión ('-'): nadie la usa y el comodín permitía cualquier ruta", () => {
    expect(cliente?.attributes["post.logout.redirect.uris"]).toBe("-");
    expect(leer("deploy/keycloak/realm-mcp-app.json")).not.toContain("/*");
  });

  it("política de contraseñas: de 12 a 128 caracteres, distinta del usuario y del correo", () => {
    const politica = realm.passwordPolicy ?? "";
    expect(politica).toMatch(/\blength\(12\)/);
    expect(politica).toMatch(/\bmaxLength\(128\)/);
    expect(politica).toMatch(/\bnotUsername\b/);
    expect(politica).toMatch(/\bnotEmail\b/);
  });
});
