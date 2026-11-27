import { adminFromRequest, audit } from "@/lib/auth/admin";
import {
  INBOX_KINDS,
  canSeeCollection,
  inboxDb,
  listInbox,
  ownedItemIds,
  ownsCollection,
  visibleItemIds,
  type InboxKind,
  type InboxPreview,
} from "@/lib/inbox";
import { linkPreview, type LinkPreview } from "@/lib/linkPreview";
import { bucketReady, signUpload, uploadPrefix } from "@/lib/mediaServer";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_KINDS: InboxKind[] = ["image", "video", "audio", "document"];

/** A message the person should see. Anything else is logged and answered generically. */
class Refusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const clip = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const uuids = (value: unknown, max: number) =>
  [...new Set((Array.isArray(value) ? value : [value]).map(String).filter((id) => UUID.test(id)))].slice(0, max);

/** Only web links are stored; a javascript: or data: URL would run when a colleague opens it. */
function webLink(value: unknown) {
  const raw = clip(value, 2000);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** The link card is always read by the server; whatever the browser sent is ignored. */
async function previewFor(url: string): Promise<InboxPreview> {
  const card: LinkPreview | null = await linkPreview(url).catch(() => null);
  if (!card) return {};
  const { title, description, image, siteName, icon } = card;
  return Object.fromEntries(Object.entries({ title, description, image, siteName, icon }).filter(([, value]) => value)) as InboxPreview;
}

/** For files the browser may only describe what it drew: a PDF's page count and a Word excerpt. */
function filePreview(raw: unknown): InboxPreview {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const pages = Number(value.pages);
  return {
    ...(Number.isInteger(pages) && pages > 0 && pages < 100_000 ? { pages } : {}),
    ...(clip(value.excerpt, 600) ? { excerpt: clip(value.excerpt, 600)! } : {}),
  };
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  try {
    const [inbox, people] = await Promise.all([listInbox(staff.email), listPeople()]);
    return json({
      ...inbox,
      people: people.map(({ email, name, avatarUrl, title }) => ({ email, name, avatarUrl, title })),
      me: staff.email,
      storage: bucketReady(),
    });
  } catch (error) {
    console.error("Inbox list failed:", error);
    return json({ error: "Shared could not be loaded. Try again." }, 500);
  }
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => ({}));
  const me = staff.email;
  const db = inboxDb();

  try {
    switch (body.op) {
      case "sign": {
        if (!bucketReady()) throw new Refusal("File storage is not set up yet, so only links and notes can be saved.", 503);
        const files = (Array.isArray(body.files) ? body.files : []).slice(0, 20) as { name?: unknown; type?: unknown; size?: unknown }[];
        if (!files.length) throw new Refusal("Choose a file.");
        const uploads = files.map((file) => {
          try {
            return signUpload(me, String(file.name || "file"), String(file.type || ""), Number(file.size));
          } catch (error) {
            throw new Refusal(error instanceof Error ? error.message : "That file cannot be uploaded.");
          }
        });
        return json({ uploads });
      }

      case "preview": {
        const url = webLink(body.url);
        if (!url) throw new Refusal("Add a web link that starts with http or https.");
        return json({ preview: await previewFor(url) });
      }

      case "create": {
        const list = (Array.isArray(body.items) ? body.items : []).slice(0, 30) as Record<string, unknown>[];
        if (!list.length) throw new Refusal("Nothing to save.");
        const collectionId = typeof body.collectionId === "string" && UUID.test(body.collectionId) ? body.collectionId : null;
        if (collectionId && !(await canSeeCollection(me, collectionId))) throw new Refusal("That group is not available.", 403);
        // Uploaded objects must be this person's own: their keys start with their folder.
        const prefix = bucketReady() ? uploadPrefix(me) : null;
        const ownKey = (value: unknown) => {
          const key = clip(value, 300);
          if (!key) return null;
          if (!prefix || !key.startsWith(prefix) || key.includes("..")) throw new Refusal("That file was not uploaded by you.", 403);
          return key;
        };

        const rows = await Promise.all(
          list.map(async (raw) => {
            const kind = INBOX_KINDS.includes(raw.kind as InboxKind) ? (raw.kind as InboxKind) : "text";
            if (FILE_KINDS.includes(kind)) {
              const fileKey = ownKey(raw.fileKey);
              if (!fileKey) throw new Refusal("A file is missing its upload.");
              const size = Number(raw.size);
              return [kind, clip(raw.title, 300) ?? clip(raw.fileName, 200), null, null, filePreview(raw.preview), fileKey, clip(raw.fileName, 200), clip(raw.mime, 120), Number.isFinite(size) && size >= 0 ? Math.round(size) : null, ownKey(raw.thumbKey)];
            }
            if (kind === "link") {
              const url = webLink(raw.url);
              if (!url) throw new Refusal("Links must start with http or https.");
              const preview = await previewFor(url);
              return ["link", clip(raw.title, 300) ?? clip(preview.title, 300), clip(raw.text, 10_000), url, preview, null, null, null, null, null];
            }
            const text = clip(raw.text, 10_000);
            if (!text) throw new Refusal("Write something first.");
            return ["text", clip(raw.title, 300), text, null, {}, null, null, null, null, null];
          })
        );

        const ids: string[] = [];
        const client = await db.connect();
        try {
          await client.query("BEGIN");
          for (const [kind, title, text, url, preview, fileKey, fileName, mime, size, thumbKey] of rows) {
            const { rows: inserted } = await client.query<{ id: string }>(
              `INSERT INTO inbox_items (owner, kind, title, text, url, preview, file_key, file_name, mime, size, thumb_key, collection_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
              [me, kind, title, text, url, JSON.stringify(preview), fileKey, fileName, mime, size, thumbKey, collectionId]
            );
            ids.push(inserted[0].id);
          }
          if (collectionId) await client.query("UPDATE inbox_collections SET updated_at = now() WHERE id = $1", [collectionId]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
        return json({ ok: true, ids });
      }

      case "update": {
        const [id] = uuids(body.id, 1);
        if (!id || !(await visibleItemIds(me, [id])).length) throw new Refusal("That item is not available.", 404);
        const owner = (await ownedItemIds(me, [id])).length === 1;
        if ("title" in body) {
          if (!owner) throw new Refusal("Only the person who added it can rename it.", 403);
          await db.query("UPDATE inbox_items SET title = $2 WHERE id = $1", [id, clip(body.title, 300)]);
        }
        if ("collectionId" in body) {
          if (body.collectionId === null) {
            // Out of a group: the item's owner, or the owner of the group it is in.
            const { rowCount } = await db.query(
              `UPDATE inbox_items i SET collection_id = NULL
                WHERE i.id = $1 AND (i.owner = $2 OR EXISTS (SELECT 1 FROM inbox_collections c WHERE c.id = i.collection_id AND c.owner = $2))`,
              [id, me]
            );
            if (!rowCount) throw new Refusal("Only the person who added it, or the group's owner, can take it out.", 403);
          } else {
            // Into a group: only the owner, because the group's people will then see it.
            const [target] = uuids(body.collectionId, 1);
            if (!owner) throw new Refusal("Only the person who added it can move it into a group.", 403);
            if (!target || !(await canSeeCollection(me, target))) throw new Refusal("That group is not available.", 403);
            await db.query("UPDATE inbox_items SET collection_id = $2 WHERE id = $1", [id, target]);
            await db.query("UPDATE inbox_collections SET updated_at = now() WHERE id = $1", [target]);
          }
        }
        return json({ ok: true });
      }

      case "move": {
        // Several items into one group at once (select mode). Only items this person owns move.
        const ids = await ownedItemIds(me, uuids(body.ids, 200));
        const [target] = uuids(body.collectionId, 1);
        if (!target || !(await canSeeCollection(me, target))) throw new Refusal("That group is not available.", 403);
        if (!ids.length) throw new Refusal("You can only move things you added.", 403);
        await db.query("UPDATE inbox_items SET collection_id = $1 WHERE id = ANY($2::uuid[])", [target, ids]);
        await db.query("UPDATE inbox_collections SET updated_at = now() WHERE id = $1", [target]);
        return json({ ok: true, moved: ids.length });
      }

      case "delete": {
        const ids = uuids(body.ids ?? body.id, 100);
        const { rowCount } = await db.query("DELETE FROM inbox_items WHERE id = ANY($1::uuid[]) AND owner = $2", [ids, me]);
        if (ids.length && !rowCount) throw new Refusal("You can only delete things you added.", 403);
        return json({ ok: true, removed: rowCount ?? 0 });
      }

      case "collection.save": {
        const name = clip(body.name, 100);
        if (!name) throw new Refusal("Name the group.");
        const kind = ["group", "property", "deal"].includes(body.kind) ? body.kind : "group";
        const values = [name, kind, kind === "property" ? clip(body.propertyId, 100) : null, kind === "property" ? clip(body.propertyTitle, 200) : null, kind === "deal" ? clip(body.dealRef, 100) : null];
        if (body.id) {
          const [id] = uuids(body.id, 1);
          if (!id || !(await ownsCollection(me, id))) throw new Refusal("Only the owner can change this group.", 403);
          await db.query(
            "UPDATE inbox_collections SET name = $2, kind = $3, property_id = $4, property_title = $5, deal_ref = $6, updated_at = now() WHERE id = $1",
            [id, ...values]
          );
          return json({ ok: true, id });
        }
        const { rows } = await db.query<{ id: string }>(
          "INSERT INTO inbox_collections (owner, name, kind, property_id, property_title, deal_ref) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [me, ...values]
        );
        const itemIds = await ownedItemIds(me, uuids(body.itemIds, 200));
        if (itemIds.length) await db.query("UPDATE inbox_items SET collection_id = $1 WHERE id = ANY($2::uuid[])", [rows[0].id, itemIds]);
        return json({ ok: true, id: rows[0].id });
      }

      case "collection.delete": {
        const [id] = uuids(body.id, 1);
        if (!id || !(await ownsCollection(me, id))) throw new Refusal("Only the owner can delete this group.", 403);
        await db.query("DELETE FROM inbox_collections WHERE id = $1", [id]);
        return json({ ok: true });
      }

      case "share": {
        const people = await listPeople();
        const known = new Set(people.map((person) => person.email.toLowerCase()));
        const emails = [...new Set((Array.isArray(body.emails) ? body.emails : []).map((email: unknown) => String(email).trim().toLowerCase()))]
          .filter((email): email is string => known.has(email as string) && email !== me)
          .slice(0, 40);
        if (!emails.length) throw new Refusal("Choose at least one person.");
        const note = clip(body.note, 300);
        const sender = people.find((person) => person.email.toLowerCase() === me)?.name ?? staff.name;

        if (body.collectionId) {
          const [id] = uuids(body.collectionId, 1);
          if (!id || !(await ownsCollection(me, id))) throw new Refusal("Only the group's owner can share it.", 403);
          const { rows: added } = await db.query<{ email: string }>(
            `INSERT INTO inbox_shares (collection_id, email, shared_by) SELECT $1, e, $2 FROM unnest($3::text[]) e ON CONFLICT DO NOTHING RETURNING email`,
            [id, me, emails]
          );
          const { rows } = await db.query<{ name: string; count: number }>(
            "SELECT name, (SELECT count(*)::int FROM inbox_items WHERE collection_id = $1) AS count FROM inbox_collections WHERE id = $1",
            [id]
          );
          if (added.length) {
            await notify(added.map((row) => row.email), {
              kind: "shared.item",
              actor: me,
              title: `${sender} shared “${rows[0]?.name}” with you`,
              body: note ?? `${rows[0]?.count ?? 0} item${rows[0]?.count === 1 ? "" : "s"}`,
              link: `/admin/shared?group=${id}`,
              meta: { id },
            });
          }
          await audit(me, "inbox.shared", id, { emails: added.map((row) => row.email), kind: "collection" });
          return json({ ok: true, added: added.length });
        }

        const ids = await ownedItemIds(me, uuids(body.itemIds, 100));
        if (!ids.length) throw new Refusal("You can only share things you added.", 403);
        const { rows: added } = await db.query<{ item_id: string; email: string }>(
          `INSERT INTO inbox_shares (item_id, email, shared_by)
           SELECT i, e, $1 FROM unnest($2::uuid[]) i CROSS JOIN unnest($3::text[]) e
           ON CONFLICT DO NOTHING RETURNING item_id, email`,
          [me, ids, emails]
        );
        // One notification per person, naming what is new to them.
        const byPerson = new Map<string, string[]>();
        for (const row of added) byPerson.set(row.email, [...(byPerson.get(row.email) ?? []), row.item_id]);
        const titles = new Map(
          (await db.query<{ id: string; title: string | null; kind: string }>("SELECT id, title, kind FROM inbox_items WHERE id = ANY($1::uuid[])", [ids])).rows.map((row) => [
            row.id,
            row.title || (row.kind === "text" ? "a note" : `a ${row.kind}`),
          ])
        );
        await Promise.all(
          [...byPerson].map(([email, itemIds]) =>
            notify([email], {
              kind: "shared.item",
              actor: me,
              title: `${sender} shared ${itemIds.length === 1 ? `“${titles.get(itemIds[0])}”` : `${itemIds.length} items`} with you`,
              body: note,
              link: `/admin/shared?item=${itemIds[0]}`,
              meta: { id: itemIds[0] },
            })
          )
        );
        await audit(me, "inbox.shared", ids[0], { emails: [...byPerson.keys()], items: ids.length });
        return json({ ok: true, added: byPerson.size });
      }

      case "unshare": {
        const email = String(body.email ?? "").trim().toLowerCase();
        const [itemId] = uuids(body.itemId, 1);
        const [collectionId] = uuids(body.collectionId, 1);
        if (!email || (!itemId && !collectionId)) throw new Refusal("Nothing to change.");
        if (collectionId && (await ownsCollection(me, collectionId))) {
          await db.query("DELETE FROM inbox_shares WHERE collection_id = $1 AND email = $2", [collectionId, email]);
        } else if (itemId && (await ownedItemIds(me, [itemId])).length) {
          await db.query("DELETE FROM inbox_shares WHERE item_id = $1 AND email = $2", [itemId, email]);
        } else if (email === me) {
          // Anyone can take themself off something shared with them.
          await db.query("DELETE FROM inbox_shares WHERE email = $1 AND (item_id = $2 OR collection_id = $3)", [me, itemId ?? null, collectionId ?? null]);
        } else {
          throw new Refusal("Only the owner can change who sees this.", 403);
        }
        return json({ ok: true });
      }

      default:
        throw new Refusal("Unknown request.");
    }
  } catch (error) {
    if (error instanceof Refusal) return json({ error: error.message }, error.status);
    console.error("Inbox request failed:", error);
    return json({ error: "That did not work. Try again." }, 500);
  }
}
