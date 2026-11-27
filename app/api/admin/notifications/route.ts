import { adminFromRequest } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

/** The signed-in person's notifications, newest first, with the unread count. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const url = new URL(request.url);
  const before = Number(url.searchParams.get("before")) || null;
  const unreadOnly = url.searchParams.get("unread") === "1";
  const pool = getPool();
  if (!pool) return json({ items: [], unread: 0 });
  const [items, unread] = await Promise.all([
    pool.query(
      `SELECT n.id::text, n.kind, n.title, n.body, n.link, n.actor, n.read_at, n.created_at,
              COALESCE(p.display_name, s.name, split_part(n.actor, '@', 1)) AS actor_name, p.avatar_url AS actor_avatar
         FROM notifications n
         LEFT JOIN staff_profiles p ON p.email = n.actor
         LEFT JOIN staff_users s ON s.email = n.actor
        WHERE n.recipient = $1 AND ($2::bigint IS NULL OR n.id < $2) AND (NOT $3 OR n.read_at IS NULL)
        ORDER BY n.id DESC LIMIT 40`,
      [staff.email, before, unreadOnly]
    ),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM notifications WHERE recipient = $1 AND read_at IS NULL", [staff.email]),
  ]);
  return json({ items: items.rows, unread: unread.rows[0]?.count ?? 0 });
}

/** { op: "read", ids? } marks some or all read; { op: "subscribe" | "unsubscribe", subscription } manages push. */
export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const pool = getPool();
  if (!pool) return json({ error: "The database is not configured." }, 503);
  const body = await request.json().catch(() => ({}));

  if (body.op === "read") {
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isFinite).slice(0, 200) : null;
    await pool.query(
      `UPDATE notifications SET read_at = now()
        WHERE recipient = $1 AND read_at IS NULL AND ($2::bigint[] IS NULL OR id = ANY($2))`,
      [staff.email, ids]
    );
    return json({ ok: true });
  }

  if (body.op === "subscribe") {
    const sub = body.subscription;
    const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
    if (!/^https:\/\//.test(endpoint) || typeof sub?.keys?.p256dh !== "string" || typeof sub?.keys?.auth !== "string") {
      return json({ error: "That subscription is not valid." }, 400);
    }
    await pool.query(
      `INSERT INTO push_subscriptions (endpoint, email, p256dh, auth, user_agent)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (endpoint) DO UPDATE SET email = EXCLUDED.email, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [endpoint.slice(0, 1000), staff.email, sub.keys.p256dh.slice(0, 200), sub.keys.auth.slice(0, 100), request.headers.get("user-agent")?.slice(0, 300) ?? null]
    );
    return json({ ok: true });
  }

  if (body.op === "unsubscribe") {
    await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND email = $2", [String(body.endpoint ?? ""), staff.email]);
    return json({ ok: true });
  }

  if (body.op === "test") {
    const { notify } = await import("@/lib/notify");
    await notify([staff.email], { kind: "shared.item", title: "Notifications are working", body: "This is a test from your Pavani account page.", link: "/admin/notifications" });
    return json({ ok: true });
  }

  return json({ error: "Unknown request." }, 400);
}
