import "server-only";
import { createHmac, createSign, randomBytes, timingSafeEqual } from "node:crypto";
import { getGoogleSettings, type GoogleSettings } from "@/lib/google/settings";

/**
 * Access tokens for Google's APIs, from whichever way the workspace is connected (Workspace → Google):
 * - "oauth": a Google account someone signed in with here; its refresh token is stored encrypted and can be
 *   replaced at any time by signing in with another account.
 * - "service_account": a key file, signed into a JWT locally; nothing leaves the server but the signed assertion.
 */
export const GOOGLE_SCOPES = {
  searchConsole: "https://www.googleapis.com/auth/webmasters",
  analytics: "https://www.googleapis.com/auth/analytics.readonly",
  ads: "https://www.googleapis.com/auth/adwords",
} as const;
const ALL_SCOPES = ["openid", "email", ...Object.values(GOOGLE_SCOPES)];

export class GoogleNotConnected extends Error {
  constructor(message = "Google is not connected yet. Someone with Manage on Search or Google Ads can connect it in Workspace → Google.") {
    super(message);
  }
}

export class GoogleApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

const cache = new Map<string, { token: string; expires: number }>();

function base64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

async function serviceAccountToken(s: GoogleSettings, scope: string) {
  const key = s.serviceAccountKey!;
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: key.client_email, scope, aud: key.token_uri || "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${base64url(signer.sign(key.private_key))}`;
  const res = await fetch(key.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !data.access_token) throw new GoogleApiError(`Google refused the service account key: ${data.error_description || data.error || res.status}`, res.status);
  return { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
}

async function refreshToken(s: GoogleSettings) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: s.oauthRefreshToken!, client_id: s.oauthClientId!, client_secret: s.oauthClientSecret! }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!res.ok || !data.access_token) {
    const reason = data.error === "invalid_grant" ? "the Google account's permission was withdrawn or has expired. Sign in with Google again in Workspace → Google." : data.error_description || data.error || String(res.status);
    throw new GoogleApiError(`Google sign-in stopped working: ${reason}`, res.status);
  }
  return { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
}

/** A bearer token for one API, cached until a minute before it expires. */
export async function googleAccessToken(scope: string, settings?: GoogleSettings) {
  const s = settings ?? (await getGoogleSettings());
  const id = s.authMode === "oauth" ? `oauth:${s.oauthAccountEmail}:${s.oauthConnectedAt}` : `sa:${s.serviceAccountEmail}`;
  const cacheKey = `${id}|${scope}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now() + 60_000) return hit.token;
  let fresh: { token: string; expires: number };
  if (s.authMode === "service_account") {
    if (!s.serviceAccountKey) throw new GoogleNotConnected("No service account key is saved. Upload one in Workspace → Google, or switch to signing in with a Google account.");
    fresh = await serviceAccountToken(s, scope);
  } else {
    if (!s.oauthClientId || !s.oauthClientSecret) throw new GoogleNotConnected("The Google sign-in app (OAuth client) is not set. Add its client ID and secret in Workspace → Google.");
    if (!s.oauthRefreshToken) throw new GoogleNotConnected("No Google account is connected. Use “Sign in with Google” in Workspace → Google.");
    if (s.oauthScopes.length && !s.oauthScopes.includes(scope)) throw new GoogleNotConnected("The connected Google account did not grant this permission. Sign in with Google again and tick every box.");
    fresh = await refreshToken(s);
  }
  cache.set(cacheKey, fresh);
  return fresh.token;
}

/** Drops cached tokens, after the connection changes. */
export function forgetGoogleTokens() {
  cache.clear();
}

/** Calls a Google JSON API with the right token and turns Google's errors into readable ones. */
export async function googleFetch<T>(scope: string, url: string, init: RequestInit & { headers?: Record<string, string> } = {}, settings?: GoogleSettings): Promise<T> {
  const token = await googleAccessToken(scope, settings);
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) },
    signal: init.signal ?? AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : {};
  if (!res.ok) {
    const err = (Array.isArray(data) ? data[0] : data) as { error?: { message?: string; status?: string; details?: unknown } };
    throw new GoogleApiError(err?.error?.message || `Google returned ${res.status}`, res.status, err?.error?.details);
  }
  return data as T;
}

/* ---------- Sign in with Google (switchable account) ---------- */

const stateKey = () => process.env.ADMIN_ENCRYPTION_KEY || "";
const sign = (value: string) => createHmac("sha256", stateKey()).update(value).digest("base64url");

export const googleRedirectUri = (origin: string) => `${origin}/api/admin/google/oauth/callback`;

/** Ties the sign-in to this admin and this browser, and expires after ten minutes. */
export function createGoogleState(admin: string) {
  const nonce = randomBytes(18).toString("base64url");
  const body = Buffer.from(JSON.stringify({ admin, nonce, exp: Date.now() + 600_000 })).toString("base64url");
  return { state: `${body}.${sign(body)}`, nonce };
}

export function readGoogleState(state: string, admin: string, cookieNonce: string | undefined) {
  const [body, signature] = state.split(".");
  if (!body || !signature || !stateKey()) return false;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { admin: string; nonce: string; exp: number };
  return data.admin === admin && data.exp > Date.now() && Boolean(cookieNonce) && data.nonce === cookieNonce;
}

export function googleAuthorizeUrl(s: GoogleSettings, origin: string, state: string, loginHint?: string) {
  const query = new URLSearchParams({
    client_id: s.oauthClientId!,
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: ALL_SCOPES.join(" "),
    access_type: "offline",
    // Always show the account chooser and the consent screen, so switching accounts works and a refresh token is issued.
    prompt: "select_account consent",
    include_granted_scopes: "true",
    state,
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
}

export async function exchangeGoogleCode(s: GoogleSettings, origin: string, code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: s.oauthClientId!, client_secret: s.oauthClientSecret!, redirect_uri: googleRedirectUri(origin) }),
  });
  const data = (await res.json().catch(() => ({}))) as { refresh_token?: string; id_token?: string; scope?: string; error_description?: string; error?: string };
  if (!res.ok || !data.refresh_token) throw new GoogleApiError(data.error_description || data.error || "Google did not return a refresh token. Remove the app's access at myaccount.google.com/permissions and try again.", res.status);
  const claims = data.id_token ? (JSON.parse(Buffer.from(data.id_token.split(".")[1], "base64url").toString("utf8")) as { email?: string }) : {};
  return { refreshToken: data.refresh_token, email: claims.email || "unknown", scopes: data.scope || "" };
}

/** Tells Google to forget the old account's permission when someone disconnects or switches. Best effort. */
export async function revokeGoogleToken(refreshToken: string | null) {
  if (!refreshToken) return;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, { method: "POST" }).catch(() => undefined);
}
