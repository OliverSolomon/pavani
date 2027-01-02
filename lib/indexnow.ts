import { getPool } from "@/lib/db";
import { SITE_URL } from "@/lib/seo";

/**
 * IndexNow: tells Bing (which feeds Copilot and ChatGPT search), Yandex, Seznam, Naver and the other participating
 * engines that a URL changed, so a new listing is fetched within minutes instead of waiting for the next crawl.
 * One submission to api.indexnow.org is shared with every participating engine.
 *
 * The key is INDEXNOW_KEY (8-128 letters, digits or dashes; a random 32-character hex string is ideal). The engines
 * confirm we own the site by fetching it back from /indexnow-key.txt. Without the key this does nothing.
 */
const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10_000;

export const KEY_PATH = "/indexnow-key.txt";

/** The configured key, or null when it is unset or not a shape IndexNow accepts. */
export function indexNowKey(): string | null {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key && /^[a-zA-Z0-9-]{8,128}$/.test(key) ? key : null;
}

export interface IndexNowResult {
  ok: boolean;
  /** HTTP status from IndexNow, or 0 when nothing was sent. */
  status: number;
  submitted: number;
  skipped?: string;
}

/** Submits these URLs. Only URLs on this site's host are sent, at most 10,000. Never throws. */
export async function submitToIndexNow(urls: string[]): Promise<IndexNowResult> {
  try {
    const key = indexNowKey();
    if (!key) {
      if (process.env.INDEXNOW_KEY) console.warn("[indexnow] INDEXNOW_KEY is not 8-128 letters, digits or dashes; skipped");
      return { ok: true, status: 0, submitted: 0, skipped: "no key" };
    }
    const host = new URL(SITE_URL).host;
    const urlList = [...new Set(urls)]
      .filter((url) => {
        try {
          return new URL(url).host === host;
        } catch {
          return false;
        }
      })
      .slice(0, MAX_URLS);
    if (!urlList.length) return { ok: true, status: 0, submitted: 0, skipped: "no URLs on this host" };

    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${SITE_URL}${KEY_PATH}`, urlList }),
      signal: AbortSignal.timeout(15_000),
    });
    // 200 = accepted, 202 = accepted while the key is still being checked.
    const ok = response.status === 200 || response.status === 202;
    if (!ok) console.warn(`[indexnow] ${response.status} for ${urlList.length} URL(s): ${(await response.text().catch(() => "")).slice(0, 300)}`);
    await recordSubmissions(urlList, ok, response.status);
    return { ok, status: response.status, submitted: ok ? urlList.length : 0 };
  } catch (error) {
    console.warn("[indexnow] submission failed:", error);
    return { ok: false, status: 0, submitted: 0 };
  }
}

/** Daily catch-up for webhooks that never arrived: every sitemap URL whose content changed in the last 48 hours. */
export async function submitRecentSitemapUrls(now = new Date()) {
  if (!indexNowKey()) return { submitted: 0, skipped: "no key" };
  const { default: sitemap } = await import("@/app/sitemap");
  const since = now.getTime() - 48 * 60 * 60 * 1000;
  const urls = (await sitemap())
    .filter((entry) => entry.lastModified && new Date(entry.lastModified).getTime() >= since)
    .map((entry) => entry.url.replace(/&amp;/g, "&"));
  if (!urls.length) return { submitted: 0, changed: 0 };
  const result = await submitToIndexNow(urls);
  // Reported, not thrown: an IndexNow hiccup should not fail the other scheduled jobs. Tomorrow's run covers it.
  return { changed: urls.length, indexnow: result };
}

/**
 * Keeps which pages were sent and whether it worked (index_submissions, migration 0014), so listings and insights that
 * went live without being sent are followed up as to-dos (lib/promote.ts). Never throws.
 */
async function recordSubmissions(urls: string[], ok: boolean, status: number) {
  const pool = getPool();
  if (!pool || !urls.length) return;
  await pool
    .query(
      `INSERT INTO index_submissions (url, ok, status, submitted_at, via) SELECT u, $2, $3, now(), 'indexnow' FROM unnest($1::text[]) AS u
       ON CONFLICT (url) DO UPDATE SET ok = EXCLUDED.ok, status = EXCLUDED.status, submitted_at = now(), via = 'indexnow'`,
      [urls, ok, status]
    )
    .catch((error) => console.error("[indexnow] could not record the send:", error));
}

/** When each page was last sent to Bing and the other engines, and whether they accepted it. Empty without a database. */
export async function lastSubmissions(urls: string[]): Promise<Map<string, { ok: boolean; at: string }>> {
  const pool = getPool();
  const map = new Map<string, { ok: boolean; at: string }>();
  if (!pool || !urls.length) return map;
  const { rows } = await pool
    .query<{ url: string; ok: boolean; submitted_at: Date; via: string | null }>("SELECT url, ok, submitted_at, via FROM index_submissions WHERE url = ANY($1)", [urls])
    .catch(() => ({ rows: [] as { url: string; ok: boolean; submitted_at: Date; via: string | null }[] }));
  // The first-run baseline only marks pages that were live before sends were recorded; it is not a real send.
  for (const row of rows) if (row.via !== "baseline") map.set(row.url, { ok: row.ok, at: new Date(row.submitted_at).toISOString() });
  return map;
}
