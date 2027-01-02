import { adminFromRequest, audit } from "@/lib/auth/admin";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { analyticsOverview } from "@/lib/google/analytics";
import { adListings, listingArea } from "@/lib/google/listings";
import { deleteSitemap, inspectUrl, listSitemaps, searchPerformance, submitSitemap } from "@/lib/google/searchConsole";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import { indexNowKey, lastSubmissions, submitToIndexNow } from "@/lib/indexnow";
import { documentUrl, SITE_URL } from "@/lib/seo";
import { lastSitemapResubmission, recentSeoRuns, runSeoHealthNow } from "@/lib/seoRuns";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Turns "not connected yet" and Google's own errors into a message the page can show, instead of a crash. */
async function safe<T>(run: () => Promise<T>): Promise<{ data?: T; error?: string; notConnected?: boolean }> {
  try {
    return { data: await run() };
  } catch (error) {
    if (error instanceof GoogleNotConnected) return { error: error.message, notConnected: true };
    if (error instanceof GoogleApiError) return { error: error.message };
    console.error("Search page:", error);
    return { error: "Something went wrong reading from Google." };
  }
}

/** The Search page: Google performance and Analytics, indexing, and the crawl health check. Needs View on Search. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "search");
  if (!staff) return Response.json({ error: "You do not have access to Search." }, { status: 403 });
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "overview";
  const days = Math.min(480, Math.max(7, Number(url.searchParams.get("days")) || 28));
  const status = toStatus(await getGoogleSettings());

  if (view === "overview") {
    const [trend, queries, pages, analytics] = await Promise.all([
      safe(() => searchPerformance({ days, dimensions: ["date"], rowLimit: 500 })),
      safe(() => searchPerformance({ days, dimensions: ["query"], rowLimit: 50 })),
      safe(() => searchPerformance({ days, dimensions: ["page"], rowLimit: 50 })),
      status.ready.analytics ? safe(() => analyticsOverview(days)) : Promise.resolve({ error: "Add the Google Analytics property in Workspace → Google.", notConnected: true }),
    ]);
    return Response.json({ status, trend, queries, pages, analytics });
  }

  if (view === "indexing") {
    const [listings, sitemaps] = await Promise.all([
      safe(async () =>
        (await adListings()).map((p) => ({ title: p.title, detail: [p.status, listingArea(p)].filter(Boolean).join(" · "), url: documentUrl("property", p.slug)!, updatedAt: p.updatedAt }))
      ),
      safe(() => listSitemaps()),
    ]);
    // When Bing was last told about each listing (on publish, "Tell Bing now" or the daily catch-up).
    const sent = await lastSubmissions((listings.data ?? []).map((l) => l.url));
    if (listings.data) listings.data = listings.data.map((l) => ({ ...l, sentAt: sent.get(l.url)?.at ?? null, sentOk: sent.get(l.url)?.ok ?? null }));
    return Response.json({ status, sitemaps, listings, sitemapUrl: `${SITE_URL}/sitemap.xml`, indexNow: Boolean(indexNowKey()), resubmitted: await lastSitemapResubmission() });
  }

  if (view === "health") return Response.json({ status, runs: await recentSeoRuns(30) });

  return Response.json({ error: "Unknown view." }, { status: 400 });
}

/** Changes from the Search page. All of them need Edit on Search. */
export async function POST(request: Request) {
  const staff = await adminFromRequest(request, "search:edit");
  if (!staff) return Response.json({ error: "This needs Edit on Search." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; url?: string; urls?: string[] };
  const sameSite = (u: unknown): u is string => {
    try {
      return typeof u === "string" && new URL(u).host === new URL(SITE_URL).host;
    } catch {
      return false;
    }
  };

  if (body.action === "inspect") {
    if (!sameSite(body.url)) return Response.json({ error: "Only pages on this website can be inspected." }, { status: 400 });
    const url = body.url;
    return Response.json(await safe(() => inspectUrl(url)));
  }

  if (body.action === "indexnow") {
    if (!indexNowKey()) return Response.json({ error: "Telling Bing isn’t set up on this website yet (the web team needs to add INDEXNOW_KEY)." }, { status: 400 });
    const urls = (Array.isArray(body.urls) ? body.urls : []).filter(sameSite).slice(0, 1000);
    if (!urls.length) return Response.json({ error: "Choose pages on this website to send." }, { status: 400 });
    const result = await submitToIndexNow(urls);
    await audit(staff.email, "search.indexnow", null, { urls: urls.length, ok: result.ok, status: result.status });
    return Response.json(result);
  }

  if (body.action === "submitSitemap" || body.action === "deleteSitemap") {
    const target = body.url || `${SITE_URL}/sitemap.xml`;
    if (!sameSite(target)) return Response.json({ error: "Only this website's sitemaps." }, { status: 400 });
    const remove = body.action === "deleteSitemap";
    const result = await safe(() => (remove ? deleteSitemap(target) : submitSitemap(target)));
    if (!result.error) await audit(staff.email, `search.${remove ? "sitemap.removed" : "sitemap.submitted"}`, target);
    return Response.json(result);
  }

  if (body.action === "runHealth") {
    const result = await runSeoHealthNow(staff.email);
    await audit(staff.email, "search.health.run", null, { healthy: result.healthy, findings: result.findings.length });
    return Response.json({ result });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
