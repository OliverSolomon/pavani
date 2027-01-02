import "server-only";
import { createSign } from "node:crypto";
import { getGoogleSettings, type GoogleSettings } from "@/lib/google/settings";

/**
 * Access tokens for Google's APIs from the service account key saved in Workspace → Google. The key is signed into a
 * JWT locally; nothing leaves the server but the signed assertion.
 */
export const GOOGLE_SCOPES = {
  searchConsole: "https://www.googleapis.com/auth/webmasters",
  analytics: "https://www.googleapis.com/auth/analytics.readonly",
  ads: "https://www.googleapis.com/auth/adwords",
} as const;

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

/** A bearer token for one API, cached until a minute before it expires. */
export async function googleAccessToken(scope: string, settings?: GoogleSettings) {
  const s = settings ?? (await getGoogleSettings());
  const cacheKey = `sa:${s.serviceAccountEmail}|${scope}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now() + 60_000) return hit.token;
  if (!s.serviceAccountKey) throw new GoogleNotConnected("No service account key is saved. Upload one in Workspace → Google.");
  const fresh = await serviceAccountToken(s, scope);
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
