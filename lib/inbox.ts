import "server-only";
import { getPool } from "@/lib/db";
import { bucketUrl } from "@/lib/media";

export type InboxKind = "link" | "image" | "video" | "audio" | "document" | "text";
export const INBOX_KINDS: InboxKind[] = ["link", "image", "video", "audio", "document", "text"];

export interface InboxPreview {
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  icon?: string;
  /** PDF page count. */
  pages?: number;
  /** The start of a Word document. */
  excerpt?: string;
}

export interface InboxItem {
  id: string;
  owner: string;
  kind: InboxKind;
  title: string | null;
  text: string | null;
  url: string | null;
  preview: InboxPreview;
  fileUrl: string | null;
  fileName: string | null;
  mime: string | null;
  size: number | null;
  thumbUrl: string | null;
  collectionId: string | null;
  sharedWith: string[];
  createdAt: string;
}

export interface InboxCollection {
  id: string;
  owner: string;
  name: string;
  kind: "group" | "property" | "deal";
  propertyId: string | null;
  propertyTitle: string | null;
  dealRef: string | null;
  sharedWith: string[];
  count: number;
  updatedAt: string;
}

export function inboxDb() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

/**
 * Who may see an item ($1 is the viewer's email): its owner, anyone it was shared with,
 * anyone its group was shared with, and the group's owner.
 */
const VISIBLE_ITEM = `(i.owner = $1
  OR EXISTS (SELECT 1 FROM inbox_shares s WHERE s.item_id = i.id AND s.email = $1)
  OR (i.collection_id IS NOT NULL AND EXISTS (SELECT 1 FROM inbox_shares s WHERE s.collection_id = i.collection_id AND s.email = $1))
  OR (i.collection_id IS NOT NULL AND EXISTS (SELECT 1 FROM inbox_collections c WHERE c.id = i.collection_id AND c.owner = $1)))`;

/** Who may see a group: its owner and anyone it was shared with. */
const VISIBLE_COLLECTION = `(c.owner = $1 OR EXISTS (SELECT 1 FROM inbox_shares s WHERE s.collection_id = c.id AND s.email = $1))`;

interface ItemRow {
  id: string;
  owner: string;
  kind: InboxKind;
  title: string | null;
  text: string | null;
  url: string | null;
  preview: InboxPreview | null;
  file_key: string | null;
  file_name: string | null;
  mime: string | null;
  size: string | number | null;
  thumb_key: string | null;
  collection_id: string | null;
  created_at: Date;
  shared_with: string[];
}

const toItem = (row: ItemRow): InboxItem => ({
  id: row.id,
  owner: row.owner,
  kind: row.kind,
  title: row.title,
  text: row.text,
  url: row.url,
  preview: row.preview ?? {},
  fileUrl: bucketUrl(row.file_key),
  fileName: row.file_name,
  mime: row.mime,
  size: row.size === null ? null : Number(row.size),
  thumbUrl: bucketUrl(row.thumb_key),
  collectionId: row.collection_id,
  sharedWith: row.shared_with ?? [],
  createdAt: new Date(row.created_at).toISOString(),
});

export async function listInbox(email: string) {
  const db = inboxDb();
  const [items, collections] = await Promise.all([
    db.query<ItemRow>(
      `SELECT i.id, i.owner, i.kind, i.title, i.text, i.url, i.preview, i.file_key, i.file_name, i.mime, i.size, i.thumb_key,
              i.collection_id, i.created_at,
              COALESCE(ARRAY(SELECT s.email FROM inbox_shares s WHERE s.item_id = i.id ORDER BY s.created_at), '{}') AS shared_with
         FROM inbox_items i
        WHERE ${VISIBLE_ITEM}
        ORDER BY i.created_at DESC
        LIMIT 500`,
      [email]
    ),
    db.query<{
      id: string;
      owner: string;
      name: string;
      kind: InboxCollection["kind"];
      property_id: string | null;
      property_title: string | null;
      deal_ref: string | null;
      updated_at: Date;
      shared_with: string[];
      count: number;
    }>(
      `SELECT c.id, c.owner, c.name, c.kind, c.property_id, c.property_title, c.deal_ref, c.updated_at,
              COALESCE(ARRAY(SELECT s.email FROM inbox_shares s WHERE s.collection_id = c.id ORDER BY s.created_at), '{}') AS shared_with,
              (SELECT count(*)::int FROM inbox_items i WHERE i.collection_id = c.id) AS count
         FROM inbox_collections c
        WHERE ${VISIBLE_COLLECTION}
        ORDER BY c.updated_at DESC`,
      [email]
    ),
  ]);
  return {
    items: items.rows.map(toItem),
    collections: collections.rows.map(
      (row): InboxCollection => ({
        id: row.id,
        owner: row.owner,
        name: row.name,
        kind: row.kind,
        propertyId: row.property_id,
        propertyTitle: row.property_title,
        dealRef: row.deal_ref,
        sharedWith: row.shared_with ?? [],
        count: row.count,
        updatedAt: new Date(row.updated_at).toISOString(),
      })
    ),
  };
}

/** The ids among `ids` this person may see. */
export async function visibleItemIds(email: string, ids: string[]) {
  if (!ids.length) return [];
  const { rows } = await inboxDb().query<{ id: string }>(`SELECT i.id FROM inbox_items i WHERE i.id = ANY($2::uuid[]) AND ${VISIBLE_ITEM}`, [email, ids]);
  return rows.map((row) => row.id);
}

export async function canSeeItem(email: string, id: string) {
  return (await visibleItemIds(email, [id])).length === 1;
}

/** The ids among `ids` this person owns. */
export async function ownedItemIds(email: string, ids: string[]) {
  if (!ids.length) return [];
  const { rows } = await inboxDb().query<{ id: string }>("SELECT id FROM inbox_items WHERE id = ANY($1::uuid[]) AND owner = $2", [ids, email]);
  return rows.map((row) => row.id);
}

export async function ownsCollection(email: string, id: string) {
  return Boolean((await inboxDb().query("SELECT 1 FROM inbox_collections WHERE id = $1 AND owner = $2", [id, email])).rowCount);
}

export async function canSeeCollection(email: string, id: string) {
  return Boolean((await inboxDb().query(`SELECT 1 FROM inbox_collections c WHERE c.id = $2 AND ${VISIBLE_COLLECTION}`, [email, id])).rowCount);
}

