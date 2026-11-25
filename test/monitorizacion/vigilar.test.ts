// Parte 9, B1 (docs/monitorizacion.md, cambio 4): comprobaciones estáticas de la parte con E/S del vigilante
// (vigilar.ts) y del aviso (avisar.ps1). La lógica se prueba en senales.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const vigilar = leer("scripts/monitorizacion/vigilar.ts");
const avisar = leer("scripts/monitorizacion/avisar.ps1");

describe("B1: vigilar.ts", () => {
  it("lee los registros por nombre de contenedor y nunca el fichero de secretos", () => {
    expect(vigilar).toContain('"logs", "--since"');
    expect(vigilar).not.toMatch(/\.env|env-file|secretos/);
  });

  // `docker inspect` sin formato devuelve el JSON completo, con las variables de entorno (secretos).
  it("pide a docker inspect solo el estado y la salud", () => {
    expect(vigilar).toContain('"inspect", "--format"');
    expect(vigilar).toContain("{{.State.Status}}");
  });

  it("verifica TLS con la raíz de la autoridad local de Caddy y nunca lo desactiva", () => {
    expect(vigilar).toContain("/data/caddy/pki/authorities/local/root.crt");
    expect(vigilar).toContain("rejectUnauthorized: true");
    expect(vigilar).not.toMatch(/NODE_TLS_REJECT_UNAUTHORIZED|rejectUnauthorized: false/);
  });

  it("se niega a escribir dentro del repositorio", () => {
    expect(vigilar).toContain("Me niego a escribir dentro del repositorio");
  });

  it("no usa dependencias: solo módulos de Node y senales.ts", () => {
    const importados = [...vigilar.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(importados.every((m) => m?.startsWith("node:") === true || m === "./senales.ts")).toBe(
      true,
    );
  });
});

describe("B1: avisar.ps1", () => {
  it("usa la notificación de Windows y, si falla, msg.exe; sin módulos de terceros", () => {
    expect(avisar).toContain("Windows.UI.Notifications.ToastNotificationManager");
    expect(avisar).toContain("msg.exe");
    expect(avisar).not.toMatch(/BurntToast|Install-Module|Import-Module/);
  });

  it("escapa el mensaje antes de meterlo en el XML de la notificación", () => {
    expect(avisar).toContain("[System.Security.SecurityElement]::Escape($Mensaje)");
  });

  // Windows PowerShell 5.1 lee como ANSI un fichero sin BOM: solo ASCII para que no se rompa.
  it("solo contiene caracteres ASCII", () => {
    expect(avisar).toMatch(/^[\x20-\x7e\r\n\t]*$/);
  });
});
