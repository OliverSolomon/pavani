import "server-only";
import { getPool } from "@/lib/db";
import { indexNowKey, submitToIndexNow } from "@/lib/indexnow";
import { notify } from "@/lib/notify";
import { peopleWith } from "@/lib/people";
import { documentUrl } from "@/lib/seo";
import { client } from "@/sanity/lib/client";

/**
 * Getting new listings and insights seen. Finds published pages that search engines were never told about (no
 * successful IndexNow send recorded in index_submissions, migration 0014, since the page last changed), turns each into
 * a to-do of kind "Indexing" with quick actions (components/admin/PromoteActions.tsx) and a notification, and closes
 * the to-do once the page is sent.
 *
 * The first run on a site with no sends recorded yet only records a baseline: every page already live is taken as
 * sent, so switching this on never floods the team with a to-do for each old listing. Without an IndexNow key nothing
 * is raised: there would be no way to send.
 */
export const INDEXING_KIND = "Indexing";
const MAX_NEW = 25;
const GRACE_MS = 30 * 60_000;
/** Marks that the pages live when this started were recorded as sent (see above). Never a real page address. */
const BASELINE = "baseline:";

export type PromoteType = "property" | "post";
export type PromoteItem = { type: PromoteType; id: string; title: string; slug: string; url: string; updatedAt: string | null };

/**
 * The to-do's link to the page: a listing's Sanity id as it is (so "Open listing" and listing pickers keep working),
 * an insight's as "post:<id>".
 */
export const todoRef = (type: PromoteType, id: string) => (type === "property" ? id : `post:${id}`);

/** Every published listing and insight with a page, as the sitemap lists them, read fresh (not from the CDN). */
export async function publishedItems(): Promise<PromoteItem[]> {
  const rows = await client
    .withConfig({ useCdn: false })
    .fetch<{ _id: string; _type: PromoteType; title: string | null; slug: string; _updatedAt: string | null }[]>(
      `*[_type in ["property", "post"] && defined(slug.current) && !(_id in path("drafts.**"))]{ _id, _type, title, "slug": slug.current, _updatedAt }`
    );
  return rows.flatMap((row) => {
    const url = documentUrl(row._type, row.slug);
    return url ? [{ type: row._type, id: row._id, title: (row.title || row.slug).replace(/\s+/g, " ").trim(), slug: row.slug, url, updatedAt: row._updatedAt }] : [];
  });
}

type Submission = { url: string; ok: boolean; submitted_at: Date };

async function submissionsFor(items: PromoteItem[]) {
  const pool = getPool();
  if (!pool || !items.length) return new Map<string, Submission>();
  const { rows } = await pool.query<Submission>("SELECT url, ok, submitted_at FROM index_submissions WHERE url = ANY($1)", [items.map((item) => item.url)]);
  return new Map(rows.map((row) => [row.url, row]));
}

/** Published pages with no successful send since they last changed. Empty on the baseline run (see above). */
export async function unsentItems(): Promise<PromoteItem[]> {
  const pool = getPool();
  if (!pool || !indexNowKey()) return [];
  const items = await publishedItems();
  // The baseline is marked by one row of its own, so sends recorded before it (the webhook) cannot skip it.
  const { rowCount: baselined } = await pool.query("SELECT 1 FROM index_submissions WHERE url = $1", [BASELINE]);
  if (!baselined) {
    await pool.query(
      `INSERT INTO index_submissions (url, ok, status, via) SELECT u, true, 0, 'baseline' FROM unnest($1::text[]) AS u ON CONFLICT (url) DO NOTHING`,
      [[BASELINE, ...items.map((item) => item.url)]]
    );
    return [];
  }
  const sent = await submissionsFor(items);
  return items.filter((item) => {
    const record = sent.get(item.url);
    const changed = item.updatedAt ? Date.parse(item.updatedAt) : 0;
    // A page published a moment ago is not flagged before its publish-time send (the Sanity webhook) is recorded.
    if (changed && Date.now() - changed < GRACE_MS) return false;
    if (!record || !record.ok) return true;
    return Boolean(changed && new Date(record.submitted_at).getTime() < changed - 60_000);
  });
}

/** Closes the open Indexing to-do for one page, once it has been sent. */
export async function closeIndexingTodo(type: PromoteType, id: string, actor = "workspace") {
  await getPool()
    ?.query(
      "UPDATE todos SET status = 'done', completed_by = $2, completed_at = now(), updated_at = now() WHERE kind = $1 AND status = 'open' AND property_id = $3",
      [INDEXING_KIND, actor, todoRef(type, id)]
    )
    .catch((error) => console.error("Closing the indexing to-do failed:", error));
}

/**
 * Closes open Indexing to-dos whose page has been sent successfully since the to-do was opened (by any route: the
 * publish webhook, "Send to search engines", the SEO page or the daily re-send), or which is no longer on the website.
 */
async function closeSentIndexingTodos(items: PromoteItem[]) {
  const pool = getPool();
  if (!pool) return 0;
  const { rows: open } = await pool.query<{ id: string; property_id: string; created_at: Date }>(
    "SELECT id, property_id, created_at FROM todos WHERE kind = $1 AND status = 'open'",
    [INDEXING_KIND]
  );
  if (!open.length) return 0;
  const byRef = new Map(items.map((item) => [todoRef(item.type, item.id), item]));
  const sent = await submissionsFor(items);
  const done = open
    .filter((todo) => {
      const item = byRef.get(todo.property_id);
      if (!item) return true;
      const record = sent.get(item.url);
      return Boolean(record?.ok && new Date(record.submitted_at).getTime() >= new Date(todo.created_at).getTime());
    })
    .map((todo) => todo.id);
  if (!done.length) return 0;
  await pool.query(
    "UPDATE todos SET status = 'done', completed_by = 'workspace', completed_at = now(), updated_at = now() WHERE id = ANY($1::uuid[]) AND status = 'open'",
    [done]
  );
  return done.length;
}

/** Opens one to-do per unsent page (never a duplicate while one is open) and tells the people who look after search. */
export async function raiseIndexingTodos(items?: PromoteItem[]) {
  const pool = getPool();
  if (!pool || !indexNowKey()) return { created: 0 };
  // The daily run (no items given) first closes to-dos for pages that have since been sent or taken down.
  const closed = items ? 0 : await closeSentIndexingTodos(await publishedItems()).catch((error) => (console.error("Closing Indexing to-dos failed:", error), 0));
  const list = items ?? (await unsentItems());
  if (!list.length) return { created: 0, closed };
  const { rows: open } = await pool.query<{ property_id: string }>(
    "SELECT property_id FROM todos WHERE kind = $1 AND status = 'open' AND property_id = ANY($2)",
    [INDEXING_KIND, list.map((item) => todoRef(item.type, item.id))]
  );
  const already = new Set(open.map((row) => row.property_id));
  const fresh = list.filter((item) => !already.has(todoRef(item.type, item.id))).slice(0, MAX_NEW);
  if (!fresh.length) return { created: 0, closed };
  const recipients = (await peopleWith("search:edit")).map((person) => person.email);
  let created = 0;
  for (const item of fresh) {
    const noun = item.type === "property" ? "listing" : "insight";
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO todos (title, notes, kind, priority, tags, property_id, property_title, created_by)
       VALUES ($1, $2, $3, 'normal', $4, $5, $6, 'workspace') RETURNING id`,
      [
        `Send to search engines: ${item.title}`.slice(0, 200),
        `This ${noun} is live on the website, but search engines have not been told about it yet.\n\n${item.url}\n\nUse “Send to search engines” below. You can also promote it with Google Ads or share it on social.`,
        INDEXING_KIND,
        ["seo", noun],
        todoRef(item.type, item.id),
        item.title.slice(0, 200),
      ]
    );
    const todoId = rows[0]?.id;
    if (!todoId) continue;
    created++;
    if (recipients.length) {
      await pool
        .query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1, unnest($2::text[]), 'workspace' ON CONFLICT DO NOTHING", [todoId, recipients])
        .catch((error) => console.error("Indexing to-do assignees:", error));
    }
    await notify(recipients, {
      kind: "seo.unsent",
      title: `Not yet sent to search engines: ${item.title}`.slice(0, 200),
      body: `The ${noun} is live, but Google, Bing and AI search have not been told. Open the to-do to send it, promote it or share it.`,
      link: `/admin/tasks?todo=${todoId}`,
      meta: { id: `seo-unsent:${item.type}:${item.id}` },
    });
  }
  return { created, closed };
}

/** Sends one page (and its list page) now, and closes its open indexing to-do when that worked. */
export async function sendNow(type: PromoteType, id: string, actor: string) {
  const item = (await publishedItems()).find((entry) => entry.type === type && entry.id === id);
  if (!item) throw new Error("That page is not published on the website yet. Publish it first.");
  if (!indexNowKey()) throw new Error("Telling Bing isn’t set up on this website yet (the web team needs to add INDEXNOW_KEY).");
  const list = documentUrl(type, "x")!.replace(/\/x$/, "");
  const result = await submitToIndexNow([item.url, list]);
  if (result.ok) await closeIndexingTodo(type, id, actor);
  return { ...result, url: item.url };
}
