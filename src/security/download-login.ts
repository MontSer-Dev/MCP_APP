import { createHash, randomBytes as nodeRandomBytes } from "node:crypto";

// Lógica pura del inicio de sesión OpenID Connect (código con PKCE, cliente público)
// que identifica en el navegador a quien descarga un Excel. Todo va inyectado:
// no hay rutas HTTP, ni Keycloak real, ni dependencias de mcp-use.

export interface VerifiedIdentity {
  readonly issuer: string;
  readonly subject: string;
}

export interface DownloadLoginOptions {
  readonly authorizationEndpoint: string;
  readonly tokenEndpoint: string;
  readonly clientId: string;
  readonly redirectUri: string;
  // Verifica firma y reclamaciones del id_token. Debe LANZAR si no es válido.
  readonly verifyIdToken: (
    idToken: string,
    expected: { readonly nonce: string; readonly clientId: string },
  ) => Promise<VerifiedIdentity>;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly randomBytes?: (n: number) => Uint8Array;
  readonly stateTtlMs?: number;
  readonly maxPending?: number;
}

export interface DownloadLogin {
  begin(grantCode: string): { readonly location: string };
  finish(params: {
    readonly state: string | undefined;
    readonly code: string | undefined;
  }): Promise<{ readonly grantCode: string; readonly identity: VerifiedIdentity } | null>;
}

interface PendingLogin {
  readonly grantCode: string;
  readonly nonce: string;
  readonly verifier: string;
  readonly expiresAt: number;
}

const DEFAULT_STATE_TTL_MS = 300_000;
const DEFAULT_MAX_PENDING = 1_000;
const TOKEN_TIMEOUT_MS = 10_000;
const MAX_PARAM_LENGTH = 2048;
const STATE_FORMAT = /^[A-Za-z0-9_-]{43}$/;

const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");

const isUsableText = (value: string | undefined): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= MAX_PARAM_LENGTH;

// Lee el id_token de la respuesta del token endpoint. Devuelve null ante cualquier fallo.
const readIdToken = async (response: Response): Promise<string | null> => {
  if (!response.ok) return null;
  const body: unknown = await response.json();
  if (typeof body !== "object" || body === null) return null;
  const idToken = (body as Record<string, unknown>)["id_token"];
  return typeof idToken === "string" && idToken.length > 0 ? idToken : null;
};

export function createDownloadLogin(options: DownloadLoginOptions): DownloadLogin {
  const doFetch = options.fetch ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const random = options.randomBytes ?? ((n: number) => nodeRandomBytes(n));
  const ttlMs = options.stateTtlMs ?? DEFAULT_STATE_TTL_MS;
  const maxPending = options.maxPending ?? DEFAULT_MAX_PENDING;
  const pending = new Map<string, PendingLogin>();

  // Quita los inicios caducados (caduca al llegar justo al límite).
  const purgeExpired = (): void => {
    const current = now();
    for (const [state, entry] of pending) {
      if (entry.expiresAt <= current) pending.delete(state);
    }
  };

  const begin = (grantCode: string): { readonly location: string } => {
    purgeExpired();
    if (pending.size >= maxPending) {
      throw new Error("Demasiados inicios de sesión pendientes.");
    }
    const state = toBase64Url(random(32));
    const nonce = toBase64Url(random(32));
    const verifier = toBase64Url(random(32));
    const challenge = createHash("sha256").update(verifier).digest().toString("base64url");
    pending.set(state, { grantCode, nonce, verifier, expiresAt: now() + ttlMs });

    const url = new URL(options.authorizationEndpoint);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", options.clientId);
    url.searchParams.set("redirect_uri", options.redirectUri);
    url.searchParams.set("scope", "openid");
    url.searchParams.set("state", state);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    return { location: url.toString() };
  };

  const finish = async (params: {
    readonly state: string | undefined;
    readonly code: string | undefined;
  }): Promise<{ readonly grantCode: string; readonly identity: VerifiedIdentity } | null> => {
    const { state, code } = params;
    if (!isUsableText(state) || !isUsableText(code) || !STATE_FORMAT.test(state)) return null;

    const entry = pending.get(state);
    if (entry === undefined) return null;
    // Un solo uso: se borra siempre al encontrarlo, falle o no lo que sigue.
    pending.delete(state);
    if (entry.expiresAt <= now()) return null;

    try {
      const response = await doFetch(options.tokenEndpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: options.redirectUri,
          client_id: options.clientId,
          code_verifier: entry.verifier,
        }).toString(),
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      });
      const idToken = await readIdToken(response);
      if (idToken === null) return null;
      const identity = await options.verifyIdToken(idToken, {
        nonce: entry.nonce,
        clientId: options.clientId,
      });
      return { grantCode: entry.grantCode, identity };
    } catch {
      // Sin detalle hacia fuera: el llamador responde con un mensaje genérico.
      return null;
    }
  };

  return { begin, finish };
}
