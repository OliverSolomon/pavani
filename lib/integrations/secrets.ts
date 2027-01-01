import "server-only";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getPool } from "@/lib/db";

/**
 * Integration keys kept in the workspace (Workspace → Integrations), so nobody has to edit hosting settings to connect
 * WhatsApp or email. Each key falls back to the environment variable of the same name. Secret values are encrypted at
 * rest and never sent to the browser; only whether they are set, and non-secret values, are.
 *
 * Call loadIntegrationSecrets() once at the start of a request that needs them, then read with integrationValue().
 */
export const INTEGRATION_KEYS = {
  WHATSAPP_PHONE_NUMBER_ID: { group: "whatsapp", label: "Phone number ID", secret: false, kind: "text", hint: "Meta Business → WhatsApp → API setup" },
  WHATSAPP_ACCESS_TOKEN: { group: "whatsapp", label: "Access token", secret: true, kind: "text", hint: "A permanent system-user token with whatsapp_business_messaging" },
  WHATSAPP_APP_SECRET: { group: "whatsapp", label: "App secret", secret: true, kind: "text", hint: "Meta app → Settings → Basic. Proves that incoming messages come from Meta" },
  WHATSAPP_VERIFY_TOKEN: { group: "whatsapp", label: "Webhook verify token", secret: true, kind: "text", hint: "Any long random text. Paste the same into Meta's webhook settings" },
  MAILTRAP_API_KEY: { group: "email", label: "Mailtrap API token", secret: true, kind: "text", hint: "Mailtrap → Sending → API tokens" },
  MAIL_FROM: { group: "email", label: "Send from", secret: false, kind: "email", hint: "An address on a domain verified in Mailtrap, for example hello@pavanirealtyco.com" },
  ENQUIRY_INBOX: { group: "email", label: "Enquiries go to (fallback)", secret: false, kind: "emails", hint: "Comma separated. Used when Content → Contact Details has no enquiry recipients" },
  NEWSLETTER_NOTIFY_EMAIL: { group: "email", label: "Newsletter sign-ups go to", secret: false, kind: "email", hint: "Who hears about new newsletter subscribers" },
} as const;

export type IntegrationKey = keyof typeof INTEGRATION_KEYS;
export type IntegrationGroup = "whatsapp" | "email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CACHE_MS = 60_000;
let cache: { at: number; values: Map<string, string> } | null = null;

export async function loadIntegrationSecrets(force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return;
  const values = new Map<string, string>();
  try {
    const rows = (await getPool()?.query<{ name: string; value: string; secret: boolean }>("SELECT name, value, secret FROM integration_secrets"))?.rows ?? [];
    for (const row of rows) {
      try {
        values.set(row.name, row.secret ? decryptSecret(row.value) : row.value);
      } catch {
        // An unreadable value (for example after the encryption key changed) falls back to the environment.
      }
    }
  } catch {
    // Before migration 0013 the table does not exist; the environment variables still work.
  }
  cache = { at: Date.now(), values };
}

/** The workspace value if set, otherwise the environment variable. */
export function integrationValue(name: IntegrationKey): string | undefined {
  return cache?.values.get(name) || process.env[name]?.trim() || undefined;
}

export type IntegrationField = {
  name: IntegrationKey;
  label: string;
  hint: string;
  secret: boolean;
  set: boolean;
  /** Non-secret values only; secrets are never sent to the browser. */
  value: string | null;
  source: "workspace" | "environment" | null;
};

/** What Integrations may show: non-secret values, and for secrets only whether and where they are set. */
export async function integrationFields(group: IntegrationGroup): Promise<IntegrationField[]> {
  await loadIntegrationSecrets(true);
  return (Object.entries(INTEGRATION_KEYS) as [IntegrationKey, (typeof INTEGRATION_KEYS)[IntegrationKey]][])
    .filter(([, meta]) => meta.group === group)
    .map(([name, meta]) => {
      const fromWorkspace = cache?.values.get(name);
      const value = fromWorkspace || process.env[name]?.trim() || null;
      return { name, label: meta.label, hint: meta.hint, secret: meta.secret, set: Boolean(value), value: meta.secret ? null : value, source: fromWorkspace ? "workspace" : value ? "environment" : null };
    });
}

/** Saves values; an empty string clears the workspace value (the environment variable, if any, applies again). */
export async function saveIntegrationValues(values: Partial<Record<IntegrationKey, string>>, actor: string) {
  const pool = getPool();
  if (!pool) throw new Error("The workspace database is not configured.");
  for (const [name, raw] of Object.entries(values) as [IntegrationKey, string][]) {
    const meta = INTEGRATION_KEYS[name];
    if (!meta) continue;
    let value = raw.trim();
    if (!value) {
      await pool.query("DELETE FROM integration_secrets WHERE name = $1", [name]);
      continue;
    }
    if (meta.kind === "email" && !EMAIL_RE.test(value)) throw new Error(`${meta.label}: enter a valid email address.`);
    if (meta.kind === "emails") {
      const list = value.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
      if (!list.length || list.some((item) => !EMAIL_RE.test(item))) throw new Error(`${meta.label}: enter email addresses separated by commas.`);
      value = list.join(", ");
    }
    await pool.query(
      `INSERT INTO integration_secrets (name, value, secret, updated_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, secret = EXCLUDED.secret, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [name, meta.secret ? encryptSecret(value) : value, meta.secret, actor]
    );
  }
  await loadIntegrationSecrets(true);
}
