import { adminFromRequest, audit, isOwnerEmail } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import type { ShareKind } from "@/lib/auth/shares";
import { getPool } from "@/lib/db";
import { sanityWriter } from "@/lib/sanityAdmin";

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPE_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,59}$/;
const DOC_RE = /^[a-zA-Z0-9._-]{1,128}$/;
const text = (value: unknown, max = 200) => (typeof value === "string" ? value.slice(0, max) : "");
const bad = (error: string, status = 400) => Response.json({ error }, { status });

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

/**
 * Confirms the item exists and returns its current title. Content ids are "<sanityType>:<docId>"
 * and are read from Sanity including drafts; designs come from the designs table.
 */
async function itemTitle(kind: ShareKind, itemId: string) {
  if (kind === "design") {
    if (!UUID_RE.test(itemId)) return null;
    try {
      const { rows } = await db().query<{ name: string }>("SELECT name FROM designs WHERE id = $1", [itemId]);
      return rows[0]?.name ?? null;
    } catch {
      // The design studio's tables arrive with its own migration.
      return null;
    }
  }
  const at = itemId.indexOf(":");
  const type = itemId.slice(0, at);
  const id = itemId.slice(at + 1).replace(/^drafts\./, "");
  if (at < 1 || !TYPE_RE.test(type) || !DOC_RE.test(id) || type.startsWith("sanity.")) return null;
  const doc = await sanityWriter().fetch<{ title?: unknown; name?: unknown } | null>(
    `*[_type == $type && _id in [$id, "drafts." + $id]] | order(_updatedAt desc)[0]{ title, name }`,
    { type, id }
  );
  if (!doc) return null;
  return String(doc.title ?? doc.name ?? type).slice(0, 160);
}

async function people(kind: ShareKind, itemId: string) {
  const { rows } = await db().query<{ email: string; ready: boolean }>(
    `SELECT s.email, EXISTS (SELECT 1 FROM staff_users u WHERE u.email = s.email AND u.active) AS ready
     FROM shared_items s WHERE s.kind = $1 AND s.item_id = $2 ORDER BY s.created_at`,
    [kind, itemId]
  );
  return rows.map((row) => ({ email: row.email, ready: row.ready || isOwnerEmail(row.email) }));
}

/**
 * { op: "list" | "add" | "remove", kind, itemId, email? }. Only people whose role covers the module
 * can invite; co-editors cannot re-share. Someone without a login is listed as waiting: a super admin
 * adds them on the Team page with a password (logins are never created here).
 */
export async function POST(request: Request) {
  const admin = await adminFromRequest(request);
  if (!admin) return bad("Unauthorized", 401);
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const op = text(body.op, 20);
    const kind = body.kind === "design" ? "design" : body.kind === "content" ? "content" : null;
    const itemId = text(body.itemId, 200);
    if (!kind || !itemId) return bad("Invalid item.");
    if (!can(admin, kind)) return bad("Unauthorized", 401);
    const title = await itemTitle(kind, itemId);
    if (!title) return bad("Save this item before sharing it.", 404);

    if (op === "list") return Response.json({ people: await people(kind, itemId) });

    const email = text(body.email, 200).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return bad("Enter a valid email address.");

    if (op === "add") {
      if (email === admin.email) return bad("You already have access.");
      await db().query(
        `INSERT INTO shared_items (kind, item_id, email, title, created_by) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (kind, item_id, email) DO UPDATE SET title = EXCLUDED.title`,
        [kind, itemId, email, title, admin.email]
      );
      const known = isOwnerEmail(email) || Boolean((await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email])).rowCount);
      await audit(admin.email, "item.shared", `${kind}:${itemId}`, { with: email });
      if (known) {
        const { notify } = await import("@/lib/notify");
        await notify([email], {
          kind: "shared.item",
          actor: admin.email,
          title: `${admin.name} invited you to edit ${title}`,
          link: kind === "design" ? `/admin/design/${itemId}` : `/admin/content/${itemId.replace(":", "/")}`,
          meta: { id: `${kind}:${itemId}` },
        });
      }
      return Response.json({ people: await people(kind, itemId), needsLogin: !known });
    }

    if (op === "remove") {
      await db().query("DELETE FROM shared_items WHERE kind = $1 AND item_id = $2 AND email = $3", [kind, itemId, email]);
      await audit(admin.email, "item.unshared", `${kind}:${itemId}`, { with: email });
      return Response.json({ people: await people(kind, itemId) });
    }
    return bad("Unknown operation.");
  } catch (error) {
    console.error("Share failed:", error);
    return bad(error instanceof Error ? error.message : "That could not be shared.", 502);
  }
}
