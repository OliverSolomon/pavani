import "server-only";
import { GOOGLE_SCOPES, GoogleNotConnected, googleFetch } from "@/lib/google/auth";
import { getGoogleSettings, type GoogleSettings } from "@/lib/google/settings";

/** Google Search Console: search performance, sitemaps and how Google sees individual pages. */
const SCOPE = GOOGLE_SCOPES.searchConsole;
const API = "https://www.googleapis.com/webmasters/v3";

async function site(settings?: GoogleSettings) {
  const s = settings ?? (await getGoogleSettings());
  if (!s.searchConsoleSite) throw new GoogleNotConnected("Choose the Search Console property in Workspace → Google.");
  return { s, site: encodeURIComponent(s.searchConsoleSite) };
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export type PerformanceRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** Search performance over the last `days` (Search Console data lags about two days). */
export async function searchPerformance(options: { days?: number; dimensions?: ("date" | "query" | "page" | "country" | "device")[]; rowLimit?: number; filterPage?: string } = {}) {
  const { s, site: id } = await site();
  const end = new Date(Date.now() - 2 * 86_400_000);
  const start = new Date(end.getTime() - ((options.days ?? 28) - 1) * 86_400_000);
  const body = {
    startDate: day(start),
    endDate: day(end),
    dimensions: options.dimensions ?? [],
    rowLimit: options.rowLimit ?? 25,
    ...(options.filterPage ? { dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: options.filterPage }] }] } : {}),
  };
  const data = await googleFetch<{ rows?: PerformanceRow[] }>(SCOPE, `${API}/sites/${id}/searchAnalytics/query`, { method: "POST", body: JSON.stringify(body) }, s);
  return { startDate: body.startDate, endDate: body.endDate, rows: data.rows ?? [] };
}

export type SitemapInfo = {
  path: string;
  lastSubmitted?: string;
  lastDownloaded?: string;
  isPending?: boolean;
  errors?: string;
  warnings?: string;
  contents?: { type: string; submitted?: string; indexed?: string }[];
};

export async function listSitemaps() {
  const { s, site: id } = await site();
  const data = await googleFetch<{ sitemap?: SitemapInfo[] }>(SCOPE, `${API}/sites/${id}/sitemaps`, {}, s);
  return data.sitemap ?? [];
}

export async function submitSitemap(url: string) {
  const { s, site: id } = await site();
  await googleFetch(SCOPE, `${API}/sites/${id}/sitemaps/${encodeURIComponent(url)}`, { method: "PUT" }, s);
}

export async function deleteSitemap(url: string) {
  const { s, site: id } = await site();
  await googleFetch(SCOPE, `${API}/sites/${id}/sitemaps/${encodeURIComponent(url)}`, { method: "DELETE" }, s);
}

export type Inspection = {
  url: string;
  verdict?: string;
  coverageState?: string;
  indexingState?: string;
  robotsTxtState?: string;
  pageFetchState?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
  link?: string;
};

/** How Google sees one page today (about 2,000 inspections a day are allowed per property). */
export async function inspectUrl(url: string): Promise<Inspection> {
  const s = await getGoogleSettings();
  if (!s.searchConsoleSite) throw new GoogleNotConnected("Choose the Search Console property in Workspace → Google.");
  const data = await googleFetch<{ inspectionResult?: { inspectionResultLink?: string; indexStatusResult?: Record<string, string> } }>(
    SCOPE,
    "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
    { method: "POST", body: JSON.stringify({ inspectionUrl: url, siteUrl: s.searchConsoleSite, languageCode: "en-GB" }) },
    s,
  );
  const r = data.inspectionResult?.indexStatusResult ?? {};
  return {
    url,
    verdict: r.verdict,
    coverageState: r.coverageState,
    indexingState: r.indexingState,
    robotsTxtState: r.robotsTxtState,
    pageFetchState: r.pageFetchState,
    lastCrawlTime: r.lastCrawlTime,
    googleCanonical: r.googleCanonical,
    userCanonical: r.userCanonical,
    link: data.inspectionResult?.inspectionResultLink,
  };
}

/** The properties the connected account can see, for picking one in Workspace → Google. */
/**
 * Adds a property to the service account's own Search Console list. An owner (or a co-owner added through the Site
 * Verification API) still has to add the site once before the API answers for it; doing it again is harmless.
 */
export async function addSearchConsoleSite(siteUrl: string) {
  await googleFetch(SCOPE, `${API}/sites/${encodeURIComponent(siteUrl)}`, { method: "PUT" });
}

export async function listSearchConsoleSites() {
  const data = await googleFetch<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(SCOPE, `${API}/sites`);
  return data.siteEntry ?? [];
}
