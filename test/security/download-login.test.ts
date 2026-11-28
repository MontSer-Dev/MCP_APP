import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createDownloadLogin } from "../../src/security/download-login.ts";
import type { VerifiedIdentity } from "../../src/security/download-login.ts";

const AUTH_ENDPOINT = "https://localhost/auth/realms/mcp-app/protocol/openid-connect/auth";
const TOKEN_ENDPOINT = "http://keycloak:8080/auth/realms/mcp-app/protocol/openid-connect/token";
const CLIENT_ID = "mcp-app-descargas";
const REDIRECT_URI = "https://localhost/descargas/retorno";
const GRANT = "grant-sintetico-0001";
const IDENTITY: VerifiedIdentity = {
  issuer: "https://localhost/auth/realms/mcp-app",
  subject: "sujeto-1",
};

const sha256Base64Url = (text: string): string =>
  createHash("sha256").update(text).digest().toString("base64url");

const jsonPromise = (body: unknown, status = 200): Promise<Response> =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );

interface Harness {
  readonly login: ReturnType<typeof createDownloadLogin>;
  readonly fetchMock: ReturnType<typeof vi.fn>;
  readonly verifyMock: ReturnType<typeof vi.fn>;
  readonly clock: { value: number };
}

const build = (
  overrides: {
    readonly fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
    readonly verifyImpl?: (
      idToken: string,
      expected: { nonce: string; clientId: string },
    ) => Promise<VerifiedIdentity>;
    readonly stateTtlMs?: number;
    readonly maxPending?: number;
  } = {},
): Harness => {
  const clock = { value: 1_000_000 };
  const fetchMock = vi.fn(
    overrides.fetchImpl ??
      (() => jsonPromise({ id_token: "id-token-sintetico", access_token: "no-se-usa" })),
  );
  const verifyMock = vi.fn(overrides.verifyImpl ?? (() => Promise.resolve(IDENTITY)));
  const login = createDownloadLogin({
    authorizationEndpoint: AUTH_ENDPOINT,
    tokenEndpoint: TOKEN_ENDPOINT,
    clientId: CLIENT_ID,
    redirectUri: REDIRECT_URI,
    verifyIdToken: verifyMock,
    fetch: fetchMock as unknown as typeof fetch,
    now: () => clock.value,
    ...(overrides.stateTtlMs === undefined ? {} : { stateTtlMs: overrides.stateTtlMs }),
    ...(overrides.maxPending === undefined ? {} : { maxPending: overrides.maxPending }),
  });
  return { login, fetchMock, verifyMock, clock };
};

const paramsOf = (location: string): URLSearchParams => new URL(location).searchParams;

const bodyOf = (fetchMock: ReturnType<typeof vi.fn>): URLSearchParams => {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return new URLSearchParams(init.body as string);
};

describe("inicio de sesión de descarga: begin", () => {
  it("construye la URL de autorización con exactamente los parámetros esperados", () => {
    const { login } = build();
    const url = new URL(login.begin(GRANT).location);
    expect(`${url.origin}${url.pathname}`).toBe(AUTH_ENDPOINT);
    const p = url.searchParams;
    expect([...p.keys()].sort()).toEqual(
      [
        "client_id",
        "code_challenge",
        "code_challenge_method",
        "nonce",
        "redirect_uri",
        "response_type",
        "scope",
        "state",
      ].sort(),
    );
    expect(p.get("response_type")).toBe("code");
    expect(p.get("client_id")).toBe(CLIENT_ID);
    expect(p.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(p.get("scope")).toBe("openid");
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get("nonce")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(p.has("prompt")).toBe(false);
  });

  it("no pone el código del permiso en la URL", () => {
    const { login } = build();
    const { location } = login.begin(GRANT);
    expect(location).not.toContain(GRANT);
  });

  it("dos inicios producen state, nonce y desafío distintos", () => {
    const { login } = build();
    const a = paramsOf(login.begin(GRANT).location);
    const b = paramsOf(login.begin(GRANT).location);
    expect(a.get("state")).not.toBe(b.get("state"));
    expect(a.get("nonce")).not.toBe(b.get("nonce"));
    expect(a.get("code_challenge")).not.toBe(b.get("code_challenge"));
  });

  it("lanza un error genérico si hay demasiados pendientes", () => {
    const { login } = build({ maxPending: 2 });
    login.begin(GRANT);
    login.begin(GRANT);
    expect(() => login.begin(GRANT)).toThrow("Demasiados inicios de sesión pendientes.");
  });

  it("purga los caducados antes de aplicar el límite de pendientes", () => {
    const { login, clock } = build({ maxPending: 2, stateTtlMs: 1_000 });
    login.begin(GRANT);
    login.begin(GRANT);
    clock.value += 1_000;
    expect(() => login.begin(GRANT)).not.toThrow();
  });
});

describe("inicio de sesión de descarga: finish, camino feliz", () => {
  it("intercambia el código con PKCE, verifica el id_token y devuelve la identidad", async () => {
    const { login, fetchMock, verifyMock } = build();
    const p = paramsOf(login.begin(GRANT).location);
    const result = await login.finish({ state: p.get("state") ?? "", code: "codigo-keycloak" });
    expect(result).toEqual({ grantCode: GRANT, identity: IDENTITY });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(TOKEN_ENDPOINT);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["content-type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = bodyOf(fetchMock);
    expect([...body.keys()].sort()).toEqual(
      ["client_id", "code", "code_verifier", "grant_type", "redirect_uri"].sort(),
    );
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("codigo-keycloak");
    expect(body.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(body.get("client_id")).toBe(CLIENT_ID);
    const verifier = body.get("code_verifier") ?? "";
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sha256Base64Url(verifier)).toBe(p.get("code_challenge"));

    expect(verifyMock).toHaveBeenCalledTimes(1);
    expect(verifyMock).toHaveBeenCalledWith("id-token-sintetico", {
      nonce: p.get("nonce"),
      clientId: CLIENT_ID,
    });
  });
});

describe("inicio de sesión de descarga: finish, entradas inválidas", () => {
  it("devuelve null con un state desconocido sin llamar a Keycloak", async () => {
    const { login, fetchMock } = build();
    login.begin(GRANT);
    expect(await login.finish({ state: "A".repeat(43), code: "c" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("devuelve null con un state de formato inválido", async () => {
    const { login, fetchMock } = build();
    for (const state of [
      "corto",
      "A".repeat(42),
      "A".repeat(44),
      `${"A".repeat(42)}!`,
      "",
      undefined,
    ]) {
      expect(await login.finish({ state, code: "c" })).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("devuelve null con un code vacío, ausente o enorme y no llama a nada", async () => {
    const { login, fetchMock, verifyMock } = build();
    const state = paramsOf(login.begin(GRANT).location).get("state") ?? "";
    for (const code of ["", undefined, "x".repeat(2049)]) {
      expect(await login.finish({ state, code })).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(verifyMock).not.toHaveBeenCalled();
  });

  it("un state repetido da null (un solo uso)", async () => {
    const { login, fetchMock } = build();
    const state = paramsOf(login.begin(GRANT).location).get("state") ?? "";
    expect(await login.finish({ state, code: "c" })).not.toBeNull();
    expect(await login.finish({ state, code: "c" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("un state caducado da null, con el límite exacto ya caducado", async () => {
    const { login, fetchMock, clock } = build({ stateTtlMs: 5_000 });
    const justBefore = paramsOf(login.begin(GRANT).location).get("state") ?? "";
    clock.value += 4_999;
    expect(await login.finish({ state: justBefore, code: "c" })).not.toBeNull();

    clock.value = 2_000_000;
    const exact = paramsOf(login.begin(GRANT).location).get("state") ?? "";
    clock.value += 5_000;
    fetchMock.mockClear();
    expect(await login.finish({ state: exact, code: "c" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("por defecto el state caduca a los 300 segundos", async () => {
    const { login, clock } = build();
    const state = paramsOf(login.begin(GRANT).location).get("state") ?? "";
    clock.value += 300_000;
    expect(await login.finish({ state, code: "c" })).toBeNull();
  });
});

describe("inicio de sesión de descarga: finish, fallos del intercambio", () => {
  const failing = async (harness: Harness): Promise<{ state: string; result: unknown }> => {
    const state = paramsOf(harness.login.begin(GRANT).location).get("state") ?? "";
    return { state, result: await harness.login.finish({ state, code: "c" }) };
  };

  it("devuelve null si el token endpoint responde 400", async () => {
    const h = build({ fetchImpl: () => jsonPromise({ error: "invalid_grant" }, 400) });
    expect((await failing(h)).result).toBeNull();
    expect(h.verifyMock).not.toHaveBeenCalled();
  });

  it("devuelve null si el token endpoint responde 500", async () => {
    const h = build({ fetchImpl: () => jsonPromise({ id_token: "t" }, 500) });
    expect((await failing(h)).result).toBeNull();
    expect(h.verifyMock).not.toHaveBeenCalled();
  });

  it("devuelve null si el cuerpo no es JSON", async () => {
    const h = build({
      fetchImpl: () => Promise.resolve(new Response("<html>no soy json</html>", { status: 200 })),
    });
    expect((await failing(h)).result).toBeNull();
  });

  it("devuelve null si no hay id_token, aunque haya access_token", async () => {
    const h = build({ fetchImpl: () => jsonPromise({ access_token: "a" }) });
    expect((await failing(h)).result).toBeNull();
    expect(h.verifyMock).not.toHaveBeenCalled();
  });

  it("devuelve null si el id_token no es un string", async () => {
    for (const bad of [123, null, { a: 1 }, ["t"], true]) {
      const h = build({ fetchImpl: () => jsonPromise({ id_token: bad }) });
      expect((await failing(h)).result).toBeNull();
      expect(h.verifyMock).not.toHaveBeenCalled();
    }
  });

  it("devuelve null si el cuerpo JSON no es un objeto", async () => {
    const h = build({ fetchImpl: () => jsonPromise(null) });
    expect((await failing(h)).result).toBeNull();
  });

  it("devuelve null si verifyIdToken lanza", async () => {
    const h = build({
      verifyImpl: () => {
        return Promise.reject(new Error("firma inválida"));
      },
    });
    expect((await failing(h)).result).toBeNull();
  });

  it("devuelve null si fetch lanza un error de red", async () => {
    const h = build({
      fetchImpl: () => {
        return Promise.reject(new TypeError("fallo de red"));
      },
    });
    expect((await failing(h)).result).toBeNull();
    expect(h.verifyMock).not.toHaveBeenCalled();
  });

  it("devuelve null si se agota el tiempo del intercambio", async () => {
    const h = build({
      fetchImpl: () => {
        return Promise.reject(new DOMException("The operation timed out.", "TimeoutError"));
      },
    });
    expect((await failing(h)).result).toBeNull();
  });

  it("un fallo consume igualmente el state", async () => {
    const h = build({ fetchImpl: () => jsonPromise({}, 500) });
    const { state } = await failing(h);
    h.fetchMock.mockClear();
    expect(await h.login.finish({ state, code: "c" })).toBeNull();
    expect(h.fetchMock).not.toHaveBeenCalled();
  });
});

describe("inicio de sesión de descarga: no se filtran secretos", () => {
  it("ningún error ni valor devuelto contiene state, code, nonce, verifier ni token", async () => {
    const secretCode = "codigo-secreto-keycloak";
    const secretToken = "id-token-secreto";
    const h = build({
      fetchImpl: () => jsonPromise({ id_token: secretToken }),
      verifyImpl: () => {
        return Promise.reject(new Error("rechazado"));
      },
    });
    const p = paramsOf(h.login.begin(GRANT).location);
    const result = await h.login.finish({ state: p.get("state") ?? "", code: secretCode });
    expect(result).toBeNull();

    const verifier = bodyOf(h.fetchMock).get("code_verifier") ?? "";
    let message = "";
    const full = build({ maxPending: 1 });
    full.login.begin(GRANT);
    try {
      full.login.begin(GRANT);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toBe("Demasiados inicios de sesión pendientes.");
    for (const secret of [p.get("state"), p.get("nonce"), verifier, secretCode, secretToken]) {
      expect(message).not.toContain(secret ?? "?");
    }
  });
});
