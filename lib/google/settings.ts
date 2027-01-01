import "server-only";
import { getPool } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/**
 * The Google connection, kept in one database row and changed only from Workspace → Google. Secrets are encrypted at
 * rest and never leave the server; the browser only ever sees `GoogleStatus`.
 *
 * Environment variables remain a fallback for the OAuth client (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET), so a site
 * that already had them keeps working until someone saves a client here.
 */
export type AuthMode = "oauth" | "service_account";

type Row = {
  auth_mode: AuthMode;
  oauth_client_id: string | null;
  oauth_client_secret: string | null;
  oauth_refresh_token: string | null;
  oauth_account_email: string | null;
  oauth_scopes: string | null;
  oauth_connected_by: string | null;
  oauth_connected_at: string | null;
  service_account_key: string | null;
  service_account_email: string | null;
  search_console_site: string | null;
  ga4_property_id: string | null;
  ads_developer_token: string | null;
  ads_customer_id: string | null;
  ads_login_customer_id: string | null;
  ads_api_version: string;
  updated_by: string | null;
  updated_at: string;
};

export type GoogleSettings = {
  authMode: AuthMode;
  oauthClientId: string | null;
  oauthClientSecret: string | null;
  oauthRefreshToken: string | null;
  oauthAccountEmail: string | null;
  oauthScopes: string[];
  oauthConnectedBy: string | null;
  oauthConnectedAt: string | null;
  serviceAccountKey: ServiceAccountKey | null;
  serviceAccountEmail: string | null;
  searchConsoleSite: string | null;
  ga4PropertyId: string | null;
  adsDeveloperToken: string | null;
  adsCustomerId: string | null;
  adsLoginCustomerId: string | null;
  adsApiVersion: string;
  updatedBy: string | null;
  updatedAt: string | null;
};

export type ServiceAccountKey = { client_email: string; private_key: string; token_uri?: string; project_id?: string };

/** What the browser may know: which parts are set, never the secrets themselves. */
export type GoogleStatus = {
  authMode: AuthMode;
  oauthClientId: string | null;
  oauthClientSecretSet: boolean;
  oauthClientFromEnv: boolean;
  oauthAccountEmail: string | null;
  oauthScopes: string[];
  oauthConnectedBy: string | null;
  oauthConnectedAt: string | null;
  serviceAccountEmail: string | null;
  searchConsoleSite: string | null;
  ga4PropertyId: string | null;
  adsDeveloperTokenSet: boolean;
  adsCustomerId: string | null;
  adsLoginCustomerId: string | null;
  adsApiVersion: string;
  updatedBy: string | null;
  updatedAt: string | null;
  /** Whether each service has everything it needs to be called. */
  ready: { account: boolean; searchConsole: boolean; analytics: boolean; ads: boolean };
};

const open = (value: string | null) => {
  if (!value) return null;
  try {
    return decryptSecret(value);
  } catch {
    return null;
  }
};

const EMPTY: GoogleSettings = {
  authMode: "oauth",
  oauthClientId: null,
  oauthClientSecret: null,
  oauthRefreshToken: null,
  oauthAccountEmail: null,
  oauthScopes: [],
  oauthConnectedBy: null,
  oauthConnectedAt: null,
  serviceAccountKey: null,
  serviceAccountEmail: null,
  searchConsoleSite: null,
  ga4PropertyId: null,
  adsDeveloperToken: null,
  adsCustomerId: null,
  adsLoginCustomerId: null,
  adsApiVersion: "v26",
  updatedBy: null,
  updatedAt: null,
};

export async function getGoogleSettings(): Promise<GoogleSettings> {
  const pool = getPool();
  let row: Row | undefined;
  if (pool) {
    try {
      row = (await pool.query<Row>("SELECT * FROM google_connection WHERE id = 1")).rows[0];
    } catch (error) {
      // Before migration 0012 the table does not exist; behave as "not connected".
      console.error("Google settings could not be read:", error);
    }
  }
  const envId = process.env.GOOGLE_CLIENT_ID || null;
  const envSecret = process.env.GOOGLE_CLIENT_SECRET || null;
  if (!row) return { ...EMPTY, oauthClientId: envId, oauthClientSecret: envSecret };
  let key: ServiceAccountKey | null = null;
  const rawKey = open(row.service_account_key);
  if (rawKey) {
    try {
      key = JSON.parse(rawKey) as ServiceAccountKey;
    } catch {
      key = null;
    }
  }
  return {
    authMode: row.auth_mode,
    oauthClientId: row.oauth_client_id || envId,
    oauthClientSecret: open(row.oauth_client_secret) || (row.oauth_client_id ? null : envSecret),
    oauthRefreshToken: open(row.oauth_refresh_token),
    oauthAccountEmail: row.oauth_account_email,
    oauthScopes: (row.oauth_scopes || "").split(" ").filter(Boolean),
    oauthConnectedBy: row.oauth_connected_by,
    oauthConnectedAt: row.oauth_connected_at,
    serviceAccountKey: key,
    serviceAccountEmail: row.service_account_email,
    searchConsoleSite: row.search_console_site,
    ga4PropertyId: row.ga4_property_id,
    adsDeveloperToken: open(row.ads_developer_token),
    adsCustomerId: row.ads_customer_id,
    adsLoginCustomerId: row.ads_login_customer_id,
    adsApiVersion: row.ads_api_version || "v26",
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

export function toStatus(s: GoogleSettings): GoogleStatus {
  const account = s.authMode === "oauth" ? Boolean(s.oauthRefreshToken && s.oauthClientId && s.oauthClientSecret) : Boolean(s.serviceAccountKey);
  return {
    authMode: s.authMode,
    oauthClientId: s.oauthClientId,
    oauthClientSecretSet: Boolean(s.oauthClientSecret),
    oauthClientFromEnv: Boolean(process.env.GOOGLE_CLIENT_ID) && s.oauthClientId === process.env.GOOGLE_CLIENT_ID,
    oauthAccountEmail: s.oauthAccountEmail,
    oauthScopes: s.oauthScopes,
    oauthConnectedBy: s.oauthConnectedBy,
    oauthConnectedAt: s.oauthConnectedAt,
    serviceAccountEmail: s.serviceAccountEmail,
    searchConsoleSite: s.searchConsoleSite,
    ga4PropertyId: s.ga4PropertyId,
    adsDeveloperTokenSet: Boolean(s.adsDeveloperToken),
    adsCustomerId: s.adsCustomerId,
    adsLoginCustomerId: s.adsLoginCustomerId,
    adsApiVersion: s.adsApiVersion,
    updatedBy: s.updatedBy,
    updatedAt: s.updatedAt,
    ready: {
      account,
      searchConsole: account && Boolean(s.searchConsoleSite),
      analytics: account && Boolean(s.ga4PropertyId),
      ads: account && Boolean(s.adsDeveloperToken && s.adsCustomerId),
    },
  };
}

/** Fields the connection form may change. A secret left undefined keeps its stored value; null clears it. */
export type GoogleUpdate = Partial<{
  authMode: AuthMode;
  oauthClientId: string | null;
  oauthClientSecret: string | null;
  serviceAccountKey: string | null;
  searchConsoleSite: string | null;
  ga4PropertyId: string | null;
  adsDeveloperToken: string | null;
  adsCustomerId: string | null;
  adsLoginCustomerId: string | null;
  adsApiVersion: string;
}>;

const digits = (value: string | null | undefined) => (value ? value.replace(/\D/g, "") || null : null);

export function validateServiceAccountKey(raw: string): ServiceAccountKey {
  let key: ServiceAccountKey;
  try {
    key = JSON.parse(raw);
  } catch {
    throw new Error("That is not a JSON key file. Download it again from Google Cloud → IAM → Service accounts → Keys.");
  }
  if (!key.client_email || !key.private_key?.includes("PRIVATE KEY")) throw new Error("The key file has no client_email or private_key. Use a JSON key for a service account.");
  return key;
}

export async function saveGoogleSettings(update: GoogleUpdate, actor: string) {
  const pool = getPool();
  if (!pool) throw new Error("The workspace database is not configured.");
  const sets: string[] = [];
  const values: unknown[] = [];
  const put = (column: string, value: unknown) => {
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  };
  if (update.authMode) put("auth_mode", update.authMode);
  if (update.oauthClientId !== undefined) put("oauth_client_id", update.oauthClientId?.trim() || null);
  if (update.oauthClientSecret !== undefined) put("oauth_client_secret", update.oauthClientSecret?.trim() ? encryptSecret(update.oauthClientSecret.trim()) : null);
  if (update.serviceAccountKey !== undefined) {
    if (update.serviceAccountKey) {
      const key = validateServiceAccountKey(update.serviceAccountKey);
      put("service_account_key", encryptSecret(JSON.stringify(key)));
      put("service_account_email", key.client_email);
    } else {
      put("service_account_key", null);
      put("service_account_email", null);
    }
  }
  if (update.searchConsoleSite !== undefined) put("search_console_site", normaliseSite(update.searchConsoleSite));
  if (update.ga4PropertyId !== undefined) put("ga4_property_id", digits(update.ga4PropertyId));
  if (update.adsDeveloperToken !== undefined) put("ads_developer_token", update.adsDeveloperToken?.trim() ? encryptSecret(update.adsDeveloperToken.trim()) : null);
  if (update.adsCustomerId !== undefined) put("ads_customer_id", digits(update.adsCustomerId));
  if (update.adsLoginCustomerId !== undefined) put("ads_login_customer_id", digits(update.adsLoginCustomerId));
  if (update.adsApiVersion) {
    if (!/^v\d{2,3}$/.test(update.adsApiVersion)) throw new Error("The Google Ads API version looks like v26.");
    put("ads_api_version", update.adsApiVersion);
  }
  put("updated_by", actor);
  await pool.query("INSERT INTO google_connection (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
  await pool.query(`UPDATE google_connection SET ${sets.join(", ")}, updated_at = now() WHERE id = 1`, values);
}

/** Stores the account someone just signed in with. Switching account simply replaces it. */
export async function saveOAuthAccount(input: { refreshToken: string; email: string; scopes: string; actor: string }) {
  const pool = getPool();
  if (!pool) throw new Error("The workspace database is not configured.");
  await pool.query("INSERT INTO google_connection (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
  await pool.query(
    `UPDATE google_connection SET auth_mode = 'oauth', oauth_refresh_token = $1, oauth_account_email = $2, oauth_scopes = $3,
       oauth_connected_by = $4, oauth_connected_at = now(), updated_by = $4, updated_at = now() WHERE id = 1`,
    [encryptSecret(input.refreshToken), input.email, input.scopes, input.actor],
  );
}

export async function disconnectOAuthAccount(actor: string) {
  await getPool()?.query(
    `UPDATE google_connection SET oauth_refresh_token = NULL, oauth_account_email = NULL, oauth_scopes = NULL,
       oauth_connected_by = NULL, oauth_connected_at = NULL, updated_by = $1, updated_at = now() WHERE id = 1`,
    [actor],
  );
}

/** Search Console names a site either as a domain property (sc-domain:example.com) or a URL prefix ending in "/". */
export function normaliseSite(value: string | null | undefined) {
  const v = value?.trim();
  if (!v) return null;
  if (/^sc-domain:/i.test(v)) return `sc-domain:${v.slice(10).toLowerCase()}`;
  if (/^https?:\/\//i.test(v)) return v.endsWith("/") ? v : `${v}/`;
  return `sc-domain:${v.replace(/^www\./i, "").toLowerCase()}`;
}
