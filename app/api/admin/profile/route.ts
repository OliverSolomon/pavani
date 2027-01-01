import { adminFromRequest } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";
import { NOTIFICATION_KINDS, DEFAULT_CHANNELS, type NotificationPrefs } from "@/lib/notify";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  await loadIntegrationSecrets();
  const pool = getPool();
  const { rows } = (await pool?.query("SELECT display_name, title, phone, avatar_url, bio, notify_prefs FROM staff_profiles WHERE email = $1", [staff.email])) ?? { rows: [] };
  const row = rows[0] ?? {};
  return json({
    email: staff.email,
    name: row.display_name ?? staff.name,
    title: row.title ?? "",
    phone: row.phone ?? "",
    avatarUrl: row.avatar_url ?? null,
    bio: row.bio ?? "",
    prefs: (row.notify_prefs ?? {}) as NotificationPrefs,
    kinds: NOTIFICATION_KINDS,
    defaults: DEFAULT_CHANNELS,
    emailEnabled: Boolean(integrationValue("MAILTRAP_API_KEY")),
  });
}

/** { op: "save", ...fields } | { op: "prefs", prefs } | { op: "onboarded" } */
export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const pool = getPool();
  if (!pool) return json({ error: "The database is not configured." }, 503);
  const body = await request.json().catch(() => ({}));

  if (body.op === "save") {
    // Photos are small WebP data URLs made in the browser, kept in the row (no file storage).
    const avatar = typeof body.avatarUrl === "string" && body.avatarUrl ? body.avatarUrl : null;
    if (avatar && (!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(avatar) || avatar.length > 80_000)) {
      return json({ error: "Choose the photo here; it must be a small image." }, 400);
    }
    await pool.query(
      `INSERT INTO staff_profiles (email, display_name, title, phone, avatar_url, bio, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (email) DO UPDATE SET display_name = $2, title = $3, phone = $4, avatar_url = $5, bio = $6, updated_at = now()`,
      [staff.email, clip(body.name, 80), clip(body.title, 80), clip(body.phone, 40), avatar, clip(body.bio, 500)]
    );
    return json({ ok: true });
  }

  if (body.op === "prefs") {
    const raw = body.prefs ?? {};
    const channels: NotificationPrefs["channels"] = {};
    for (const kind of Object.keys(NOTIFICATION_KINDS) as (keyof typeof NOTIFICATION_KINDS)[]) {
      const entry = raw.channels?.[kind];
      if (entry && typeof entry === "object") channels[kind] = { app: entry.app !== false, push: Boolean(entry.push), email: Boolean(entry.email) };
    }
    const prefs: NotificationPrefs = { enabled: raw.enabled !== false, asked: true, channels };
    await pool.query(
      `INSERT INTO staff_profiles (email, notify_prefs, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET notify_prefs = staff_profiles.notify_prefs || $2, updated_at = now()`,
      [staff.email, JSON.stringify(prefs)]
    );
    return json({ ok: true, prefs });
  }

  if (body.op === "onboarded") {
    // Remembers that the welcome flow ran, so it shows once per person, not once per browser.
    await pool.query(
      `INSERT INTO staff_profiles (email, notify_prefs, updated_at) VALUES ($1, '{"onboarded": true}', now())
       ON CONFLICT (email) DO UPDATE SET notify_prefs = staff_profiles.notify_prefs || '{"onboarded": true}', updated_at = now()`,
      [staff.email]
    );
    return json({ ok: true });
  }

  return json({ error: "Unknown request." }, 400);
}
