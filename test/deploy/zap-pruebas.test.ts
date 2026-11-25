import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Parte 9, A1: cliente zap-pruebas, solo en el entorno de pruebas (decisión del responsable, L4).
const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const script = leer("scripts/pruebas/crear-cliente-zap.sh");
const realm = JSON.parse(leer("deploy/keycloak/realm-mcp-app.json")) as {
  clients: { clientId: string; directAccessGrantsEnabled: boolean }[];
};

describe("A1: cliente zap-pruebas del entorno de pruebas", () => {
  it("solo actúa sobre el proyecto mcp-app-pruebas, nunca sobre la producción local", () => {
    expect(script).toMatch(/^proyecto=mcp-app-pruebas$/m);
    expect(script).toContain('"${proyecto}-keycloak-1"');
    expect(script).not.toContain("mcp-app-produccion");
  });

  it("crea un cliente público solo con el flujo de contraseña y tokens de una hora", () => {
    expect(script).toContain("clientId=zap-pruebas");
    expect(script).toContain("publicClient=true");
    expect(script).toContain("directAccessGrantsEnabled=true");
    expect(script).toContain("standardFlowEnabled=false");
    expect(script).toContain("fullScopeAllowed=false");
    expect(script).toContain('attributes."access.token.lifespan"=3600');
  });

  it("las credenciales del administrador no salen del contenedor de Keycloak", () => {
    expect(script).toContain('"$KC_BOOTSTRAP_ADMIN_PASSWORD"');
    expect(script).toMatch(/<<'KC'/);
    expect(script).not.toMatch(/env\.pruebas|--env-file/);
  });

  it("el análisis de API usa la imagen de ZAP fijada y solo la red del entorno de pruebas", () => {
    const api = leer("scripts/pruebas/zap-api.sh");
    expect(api).toMatch(/^proyecto=mcp-app-pruebas$/m);
    expect(api).toContain('--network "container:${proyecto}-caddy-1"');
    expect(api).toContain(
      "ghcr.io/zaproxy/zaproxy@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af",
    );
    expect(api).not.toContain("mcp-app-produccion");
  });

  it("ZAP nunca se queda colgado: tiempo de espera corto y duración máxima del análisis", () => {
    const conf = leer("scripts/pruebas/zap/zap.conf");
    expect(conf).toMatch(/^connection\.timeoutInSecs=10$/m);
    expect(conf).toMatch(/^scanner\.maxRuleDurationInMins=5$/m);
    expect(conf).toMatch(/^scanner\.maxScanDurationInMins=45$/m);
  });

  it("ZAP lee las respuestas SSE del servidor como JSON para no retener conexiones", () => {
    const conf = leer("scripts/pruebas/zap/zap.conf");
    expect(conf).toMatch(/^replacer\.full_list\(1\)\.matchtype=RESP_HEADER_STR$/m);
    expect(conf).toMatch(/^replacer\.full_list\(1\)\.matchstr=Content-Type: text\/event-stream$/m);
    expect(conf).toMatch(
      /^replacer\.full_list\(1\)\.replacement=Content-Type: application\/json$/m,
    );
  });

  it("guarda el registro interno de ZAP junto a los informes, aunque el análisis falle", () => {
    expect(leer("scripts/pruebas/zap/analizar.sh")).toContain(
      "trap 'cp /home/zap/.ZAP/zap.log /zap/wrk/zap.log 2>/dev/null || true' EXIT",
    );
  });

  it("el token de pepe llega a ZAP solo por variable de entorno y nunca se muestra", () => {
    expect(leer("scripts/pruebas/zap-api.sh")).toContain("/zap/plan/analizar.sh");
    const api = leer("scripts/pruebas/zap/analizar.sh");
    expect(api).toContain("token=$(python3 -I /zap/plan/preparar.py)");
    expect(api).toContain("unset PEPE_PASSWORD LUIS_PASSWORD");
    expect(api).toContain('export ZAP_AUTH_HEADER_VALUE="Bearer $token"');
    expect(api).not.toMatch(/echo[^\n]*(token|ZAP_AUTH_HEADER_VALUE)/);
  });

  it("solo el entorno de pruebas sube los límites de peticiones, y solo los de la aplicación", () => {
    const zap = leer("deploy/pruebas/docker-compose.zap.yml");
    expect(zap).toContain('RATE_LIMIT_PER_MINUTE: "100000"');
    expect(zap).toContain('PERSON_RATE_LIMIT_PER_MINUTE: "100000"');
    expect(zap).toContain('WRITE_LIMIT_PER_MINUTE: "100000"');
    expect(zap).toContain('WRITE_LIMIT_PER_DAY: "1000000"');
    expect(zap).toContain("-p mcp-app-pruebas");
    expect(zap.match(/^ {2}\w+:$/gm)).toEqual(["  app:"]);
    expect(leer("deploy/docker-compose.yml")).not.toContain("RATE_LIMIT");
  });

  it("el OpenAPI cubre las cinco herramientas y apunta a una tarea de otro usuario", () => {
    const plantilla = leer("scripts/pruebas/zap/mcp-openapi.plantilla.yaml");
    for (const tool of [
      "listar_tareas",
      "crear_tarea",
      "completar_tarea",
      "editar_tarea",
      "borrar_tarea",
    ]) {
      expect(plantilla).toContain(tool);
    }
    expect(plantilla).toContain("__ID_TAREA_AJENA__");
    expect(leer("scripts/pruebas/zap/preparar.py")).toContain('"luis"');
  });

  it("el realm de producción sigue sin el flujo de contraseña y sin el cliente zap-pruebas", () => {
    expect(realm.clients.map((c) => c.clientId)).not.toContain("zap-pruebas");
    expect(realm.clients.every((c) => !c.directAccessGrantsEnabled)).toBe(true);
  });
});
