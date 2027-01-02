import "server-only";
import { getPool } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

/**
 * The Google connection, kept in one database row and changed only from Workspace → Google. Secrets are encrypted at
 * rest and never leave the server; the browser only ever sees `GoogleStatus`.
 *
 * Google is connected only with a service account key. "Sign in with Google" (OAuth) was removed because of Google's
 * app verification steps; the old oauth_* columns are left empty (migration 0015) and are no longer read.
 */
type Row = {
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
  if (!row) return EMPTY;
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
  const account = Boolean(s.serviceAccountKey);
  return {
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
  if (update.serviceAccountKey !== undefined) {
    if (update.serviceAccountKey) {
      const key = validateServiceAccountKey(update.serviceAccountKey);
      put("service_account_key", encryptSecret(JSON.stringify(key)));
      put("service_account_email", key.client_email);
      put("auth_mode", "service_account");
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

/** Search Console names a site either as a domain property (sc-domain:example.com) or a URL prefix ending in "/". */
export function normaliseSite(value: string | null | undefined) {
  const v = value?.trim();
  if (!v) return null;
  if (/^sc-domain:/i.test(v)) return `sc-domain:${v.slice(10).toLowerCase()}`;
  if (/^https?:\/\//i.test(v)) return v.endsWith("/") ? v : `${v}/`;
  return `sc-domain:${v.replace(/^www\./i, "").toLowerCase()}`;
}
