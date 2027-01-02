"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PiArrowsClockwise, PiLightning, PiMagnifyingGlass, PiPaperPlaneTilt } from "react-icons/pi";
import type { GoogleStatus } from "@/lib/google/settings";
import type { SeoRun, SitemapResubmission } from "@/lib/seoRuns";
import { HelpTip, Tooltip } from "@/components/admin/Tooltip";
import AiReferrals from "@/components/admin/google/AiReferrals";
import GoogleVerdict, { type Inspection } from "@/components/admin/google/GoogleVerdict";
import { FINDING_KIND, FINDING_LEVEL, ago, plainChannel, plainFinding, splitFinding } from "@/components/admin/google/plain";
import { Card, DIVIDE, LINK, NotConnected, Notice, PageHead, Pill, PRIMARY, SECONDARY, Spark, Stat, Tabs, api, n0, pct, shortDate } from "@/components/admin/google/ui";

type Result<T> = { data?: T; error?: string; notConnected?: boolean };
type Row = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
type Perf = { startDate: string; endDate: string; rows: Row[] };
type Overview = {
  status: GoogleStatus;
  trend: Result<Perf>;
  queries: Result<Perf>;
  pages: Result<Perf>;
  analytics: Result<{ channels: { dims: string[]; values: number[] }[]; landing: { dims: string[]; values: number[] }[] }>;
};
type Sitemap = { path: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string; contents?: { type: string; submitted?: string; indexed?: string }[] };
type Listing = { title: string; detail: string; url: string; updatedAt: string | null; sentAt?: string | null; sentOk?: boolean | null };
type Indexing = {
  status: GoogleStatus;
  sitemaps: Result<Sitemap[]>;
  listings: Result<Listing[]>;
  sitemapUrl: string;
  indexNow: boolean;
  resubmitted: { ranAt: string; result: SitemapResubmission | null } | null;
};

type Tab = "overview" | "indexing" | "health";

/** The explanations behind every ⓘ and tooltip on this page, in one place so the wording stays consistent. */
const HELP = {
  clicks: "How many times someone clicked through to the website from a Google search result.",
  shown: "How many times the website appeared in someone’s Google results, whether or not they clicked. Google calls these impressions.",
  clickRate: "Out of every time the website was shown in Google, how often someone clicked. Google calls this CTR. 2–5% is typical.",
  position: "Where the website usually appears in Google’s results: 1 is the top, 10 is the bottom of the first page. Lower is better.",
  queries: "The words people typed into Google before the website appeared in their results.",
  pages: "The pages of the website that appeared in Google, and how often each was clicked.",
  analytics: "Visits to the website from Google Analytics, split by where people came from. Enquiries are forms sent, WhatsApp taps and calls.",
  sitemap:
    "The site list (a sitemap) is a file listing every page on the website, so Google can find new and changed listings. It updates by itself whenever something is published, and the workspace sends it to Google again every morning.",
  sitemapResubmit: "Asks Google to read the site list again now. The workspace already does this every morning, so it’s only needed after a big change, or if Google shows a problem here. It doesn’t change the website.",
  sitemapPending: "Google has the list but hasn’t read it yet. Normal for a day or two after it’s sent.",
  sitemapOk: "Google read the list without problems. Nothing to do.",
  sitemapError: "Google couldn’t read the list properly, so pages in it may not show up. Tell the web team, then press “Send to Google again” once it’s fixed.",
  sitemapRemove: "Takes this old or broken list off Google’s records. It doesn’t delete any pages from the website.",
  listings: "Each published listing and how search engines see it. Bing also powers ChatGPT search and Copilot. Google finds changes from the site list.",
  tellBing:
    "Asks Bing to visit this page again now, instead of waiting. Bing also powers ChatGPT search and Copilot. This happens automatically whenever the listing is published, so you only need it if a change isn’t showing up.",
  tellBingAll:
    "Asks Bing to visit every listing below again now. Bing also powers ChatGPT search and Copilot. Publishing does this for each listing automatically, so you only need it after a change across many listings, like new prices.",
  checkGoogle: "Asks Google how it sees this page today: whether it’s in Google search and when Google last visited.",
  bingTold: "When Bing was last asked to look at this page, either automatically on publishing or with “Tell Bing now”. (Technically, through IndexNow.)",
  health:
    "Every morning at 08:00 the workspace opens the site the way Google, Bing, ChatGPT, Claude and Perplexity do: it reads the site list and the access rules (robots.txt), opens a sample of pages including the ten newest listings, checks the hidden page details Google reads, and alerts the content team if anything would stop pages being found.",
  runCheck: "Runs the same check now instead of waiting for tomorrow morning. It is kept as its own entry and never replaces the morning run. Takes up to a minute.",
  allReadable: "Search engines and AI assistants could read everything that was checked. Nothing to do.",
  problems: "Something would stop some pages being found. See the list below; anything marked “Needs fixing” should go to the web team.",
};

/** A clock for "5 min ago" labels, updated every half minute. 0 until the page is running in the browser. */
function useNow() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const every = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  return now;
}

const BING_REFUSED = "Bing didn’t accept the request just now. Nothing is lost; try again in a few minutes.";

export default function SearchApp({ canEdit, canManage, initialTab }: { canEdit: boolean; canManage: boolean; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [days, setDays] = useState(28);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [indexing, setIndexing] = useState<Indexing | null>(null);
  const [runs, setRuns] = useState<SeoRun[] | null>(null);
  const [inspections, setInspections] = useState<Record<string, Result<Inspection> | "loading">>({});
  const [busy, setBusy] = useState<string | null>(null);
  // Each listing row sends on its own, so pressing one "Tell Bing now" never ties up the other rows.
  const [sending, setSending] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: ReactNode } | null>(null);
  // Listings told to Bing during this visit, so their row updates straight away without a reload.
  const [told, setTold] = useState<Record<string, string>>({});
  const now = useNow();

  const load = useCallback(async () => {
    try {
      if (tab === "overview") setOverview(await api<Overview>(`/api/admin/search?view=overview&days=${days}`));
      if (tab === "indexing") setIndexing(await api<Indexing>("/api/admin/search?view=indexing"));
      if (tab === "health") setRuns((await api<{ runs: SeoRun[] }>("/api/admin/search?view=health")).runs);
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    }
  }, [tab, days]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const act = async (label: string, body: Record<string, unknown>, done?: (data: unknown) => void) => {
    setBusy(label);
    setNotice(null);
    try {
      const data = await api<Record<string, unknown>>("/api/admin/search", { json: body });
      if (typeof data.error === "string") setNotice({ tone: "error", text: data.error });
      else done?.(data);
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const inspect = (url: string) => {
    setInspections((m) => ({ ...m, [url]: "loading" }));
    void api<Result<Inspection>>("/api/admin/search", { json: { action: "inspect", url } }).then(
      (r) => setInspections((m) => ({ ...m, [url]: r })),
      (e) => setInspections((m) => ({ ...m, [url]: { error: (e as Error).message } })),
    );
  };

  /** One listing: a toast with its title (the row may be far down the page), and "Bing told · just now" on the row. */
  const tellBing = async (l: Listing) => {
    setSending((s) => new Set(s).add(l.url));
    try {
      const d = await api<Record<string, unknown>>("/api/admin/search", { json: { action: "indexnow", urls: [l.url] } });
      if (typeof d.error === "string") return void toast.error(d.error);
      if ((d as { ok?: boolean }).ok === false) return void toast.error(BING_REFUSED);
      setTold((m) => ({ ...m, [l.url]: new Date().toISOString() }));
      toast.success(`Bing has been asked to look at “${l.title}” again.`, { description: "It usually updates within a day or two." });
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSending((s) => {
        const next = new Set(s);
        next.delete(l.url);
        return next;
      });
    }
  };

  const tellBingAll = (listings: Listing[]) =>
    void act("indexnow", { action: "indexnow", urls: listings.map((l) => l.url) }, (d) => {
      const r = d as { ok?: boolean; submitted?: number };
      if (r.ok === false) return setNotice({ tone: "error", text: BING_REFUSED });
      const at = new Date().toISOString();
      setTold((m) => ({ ...m, ...Object.fromEntries(listings.map((l) => [l.url, at])) }));
      const n = r.submitted ?? listings.length;
      setNotice({ tone: "ok", text: `Bing has been asked to look at ${n} listing${n === 1 ? "" : "s"} again. It usually updates within a day or two.` });
    });

  const totals = (rows: Row[] = []) => {
    const clicks = rows.reduce((a, r) => a + r.clicks, 0);
    const impressions = rows.reduce((a, r) => a + r.impressions, 0);
    const position = impressions ? rows.reduce((a, r) => a + r.position * r.impressions, 0) / impressions : 0;
    return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position };
  };

  return (
    <div className="max-w-5xl pb-16">
      <PageHead
        title="SEO & Indexing"
        lead="How the website does on Google, whether listings are showing up in search, and a daily check that search engines and AI assistants can read every page."
        actions={
          <button type="button" className={SECONDARY} onClick={() => void load()}>
            <PiArrowsClockwise size={15} aria-hidden="true" /> Refresh
          </button>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { id: "overview", label: "Performance" },
          { id: "indexing", label: "Listings in search" },
          { id: "health", label: "Daily site check" },
        ]}
      />
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {tab === "overview" && (
        <>
          <div className="mt-4 flex gap-2" role="group" aria-label="Period">
            {[7, 28, 90].map((d) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`min-h-10 px-3 text-xs ${days === d ? "bg-[#82000d] text-[#faf8f4]" : "border border-white/15 text-white/60"}`}>
                Last {d} days
              </button>
            ))}
          </div>
          {!overview ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : overview.trend.error ? (
            overview.trend.notConnected ? <NotConnected message={overview.trend.error} canFix={canManage} /> : <Notice tone="error">{overview.trend.error}</Notice>
          ) : (
            <>
              {(() => {
                const t = totals(overview.trend.data?.rows);
                return (
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Stat label="Clicks" value={n0(t.clicks)} help={HELP.clicks} />
                    <Stat label="Times shown" value={n0(t.impressions)} help={HELP.shown} />
                    <Stat label="Click rate" value={pct(t.ctr)} help={HELP.clickRate} />
                    <Stat label="Average position" value={t.position ? t.position.toFixed(1) : "–"} help={HELP.position} />
                  </div>
                );
              })()}
              <Card title={`Clicks from Google · ${overview.trend.data?.startDate} to ${overview.trend.data?.endDate}`} help={HELP.clicks}>
                <Spark label="Clicks per day" points={(overview.trend.data?.rows ?? []).map((r) => ({ x: r.keys[0], y: r.clicks }))} />
              </Card>
              <div className="grid gap-x-5 lg:grid-cols-2">
                <Card title="What people searched" help={HELP.queries}>
                  <Table rows={overview.queries.data?.rows ?? []} label="Search" />
                </Card>
                <Card title="Pages they landed on" help={HELP.pages}>
                  <Table rows={overview.pages.data?.rows ?? []} label="Page" url />
                </Card>
              </div>
              <Card title="Visits and enquiries" help={HELP.analytics}>
                {overview.analytics.error ? (
                  overview.analytics.notConnected ? <NotConnected message={overview.analytics.error} canFix={canManage} /> : <Notice tone="error">{overview.analytics.error}</Notice>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <thead>
                        <tr className="text-left text-xs font-semibold text-white/55">
                          <th className="py-2">Where they came from</th>
                          <th className="py-2 text-right">Visits</th>
                          <th className="py-2 text-right">People</th>
                          <th className="py-2 text-right">Enquiries</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.07]">
                        {(overview.analytics.data?.channels ?? []).map((r) => (
                          <tr key={r.dims[0]}>
                            <td className="py-2" title={r.dims[0]}>
                              {plainChannel(r.dims[0])}
                            </td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[0])}</td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[1])}</td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[2])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
              <AiReferrals />
            </>
          )}
        </>
      )}

      {tab === "indexing" && (
        <>
          {!indexing ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : (
            <>
              <Card
                title="Site list in Google"
                help={HELP.sitemap}
                aside={
                  canEdit && !indexing.sitemaps.notConnected ? (
                    <Tooltip content={HELP.sitemapResubmit}>
                      <button
                        type="button"
                        className={SECONDARY}
                        disabled={busy !== null}
                        onClick={() =>
                          void act("sitemap", { action: "submitSitemap", url: indexing.sitemapUrl }, () => {
                            setNotice({ tone: "ok", text: "Google has been sent the site list again. It usually reads it within a day." });
                            void load();
                          })
                        }
                      >
                        <PiPaperPlaneTilt size={15} aria-hidden="true" /> {busy === "sitemap" ? "Sending…" : "Send to Google again"}
                      </button>
                    </Tooltip>
                  ) : null
                }
              >
                <p className="mb-3 text-xs text-white/55">
                  The list of every page on the website that Google reads to find new and changed listings. It updates by itself when something is published.
                  <Resubmitted value={indexing.resubmitted} now={now} />
                </p>
                {indexing.sitemaps.error ? (
                  indexing.sitemaps.notConnected ? <NotConnected message={indexing.sitemaps.error} canFix={canManage} /> : <Notice tone="error">{indexing.sitemaps.error}</Notice>
                ) : (indexing.sitemaps.data ?? []).length === 0 ? (
                  <Notice tone="warn">Google hasn’t been given the site list yet, so it may miss new listings. Press “Send to Google again”.</Notice>
                ) : (
                  <ul className={`${DIVIDE} text-sm`}>
                    {(indexing.sitemaps.data ?? []).map((s) => {
                      const bad = Number(s.errors ?? 0) > 0 || !/sitemap/i.test(s.path);
                      return (
                        <li key={s.path} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <span className="min-w-0 break-all">{s.path}</span>
                          <span className="flex flex-wrap items-center gap-2 text-xs text-white/55">
                            {s.contents?.map((c) => `${c.submitted ?? 0} ${c.type === "web" ? "pages" : c.type}`).join(", ")}
                            {s.lastDownloaded && ` · Google last read it ${new Date(s.lastDownloaded).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`}
                            <span className="inline-flex items-center">
                              {bad ? (
                                <Pill tone="bad">{Number(s.errors ?? 0) > 1 ? `${s.errors} problems` : "Problem"}</Pill>
                              ) : s.isPending ? (
                                <Pill tone="warn">Waiting for Google</Pill>
                              ) : (
                                <Pill tone="good">Read by Google ✓</Pill>
                              )}
                              <HelpTip label="this status">{bad ? HELP.sitemapError : s.isPending ? HELP.sitemapPending : HELP.sitemapOk}</HelpTip>
                            </span>
                            {canEdit && bad && s.path !== indexing.sitemapUrl && (
                              <Tooltip content={HELP.sitemapRemove}>
                                <button type="button" className={`${LINK} min-h-9`} disabled={busy !== null} onClick={() => void act("del", { action: "deleteSitemap", url: s.path }, () => { setNotice({ tone: "ok", text: "That list has been taken off Google’s records." }); void load(); })}>
                                  Remove from Google
                                </button>
                              </Tooltip>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              <Card
                title="Listings, newest first"
                help={HELP.listings}
                aside={
                  canEdit && indexing.indexNow && indexing.listings.data?.length ? (
                    <Tooltip content={HELP.tellBingAll}>
                      <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => tellBingAll(indexing.listings.data!)}>
                        <PiLightning size={15} aria-hidden="true" /> {busy === "indexnow" ? "Telling Bing…" : "Tell Bing about all"}
                      </button>
                    </Tooltip>
                  ) : null
                }
              >
                <p className="mb-3 text-xs text-white/55">
                  When a listing is published or changed, Bing (which also powers ChatGPT search and Copilot) is told straight away, and Google picks it up from the site list. Use “Check in Google” to see whether a listing is on Google, and “Tell Bing now” if a change isn’t showing up.
                </p>
                {indexing.listings.error && <Notice tone="error">{indexing.listings.error}</Notice>}
                <ul className={DIVIDE}>
                  {(indexing.listings.data ?? []).map((l) => {
                    const r = inspections[l.url];
                    const toldNow = told[l.url];
                    const sentAt = toldNow ?? l.sentAt;
                    const refused = !toldNow && l.sentOk === false;
                    return (
                      <li key={l.url} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
                        <div className="min-w-0">
                          <a href={l.url} target="_blank" rel="noreferrer" className="block truncate hover:underline">
                            {l.title}
                          </a>
                          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-white/50">
                            {l.detail && <span>{l.detail}</span>}
                            {l.updatedAt && <span>· changed {shortDate(l.updatedAt)}</span>}
                            {indexing.indexNow && (
                              <Tooltip content={refused ? `${HELP.bingTold} Bing turned the last request down; press “Tell Bing now” to try again.` : HELP.bingTold}>
                                <span tabIndex={0} className={`cursor-help underline decoration-dotted underline-offset-2 ${refused ? "text-[#f0a08a]" : ""}`}>
                                  · {sentAt ? (refused ? `Bing didn’t accept it · ${ago(sentAt, now)}` : `Bing told · ${ago(sentAt, now)}`) : "Bing not told yet"}
                                </span>
                              </Tooltip>
                            )}
                          </p>
                          {r && r !== "loading" && (r.error ? <p className="mt-1 text-xs text-[#f0a08a]">{r.error}</p> : r.data && <GoogleVerdict data={r.data} />)}
                        </div>
                        {canEdit && (
                          <div className="flex flex-wrap gap-2">
                            <Tooltip content={HELP.checkGoogle}>
                              <button type="button" className={SECONDARY} disabled={r === "loading"} onClick={() => inspect(l.url)}>
                                <PiMagnifyingGlass size={14} aria-hidden="true" /> {r === "loading" ? "Asking Google…" : "Check in Google"}
                              </button>
                            </Tooltip>
                            {indexing.indexNow && (
                              <Tooltip content={HELP.tellBing}>
                                <button type="button" className={SECONDARY} disabled={sending.has(l.url) || busy === "indexnow"} aria-label={`Tell Bing now about ${l.title}`} onClick={() => void tellBing(l)}>
                                  <PiLightning size={14} aria-hidden="true" /> {sending.has(l.url) ? "Telling Bing…" : "Tell Bing now"}
                                </button>
                              </Tooltip>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </>
          )}
        </>
      )}

      {tab === "health" && (
        <>
          <Card
            title="Daily site check"
            help={HELP.health}
            aside={
              canEdit ? (
                <Tooltip content={HELP.runCheck}>
                  <button
                    type="button"
                    className={PRIMARY}
                    disabled={busy !== null}
                    onClick={() =>
                      void act("run", { action: "runHealth" }, (d) => {
                        const healthy = (d as { result?: { healthy?: boolean } }).result?.healthy;
                        setNotice(healthy ? { tone: "ok", text: "The check has finished: everything is readable. The result is at the top of the list below." } : { tone: "error", text: "The check has finished and found problems. See the newest entry below." });
                        void load();
                      })
                    }
                  >
                    {busy === "run" ? "Checking the site…" : "Run check now"}
                  </button>
                </Tooltip>
              ) : null
            }
          >
            <p className="text-sm text-white/60">
              Every morning at 08:00 the workspace opens the website the way Google, Bing, ChatGPT, Claude and Perplexity do, and warns the content team if anything would stop pages being found.
            </p>
          </Card>
          {!runs ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : runs.length === 0 ? (
            <Notice>No checks have run yet. The first runs tomorrow at 08:00, or press “Run check now”.</Notice>
          ) : (
            runs.map((run, i) => {
              const r = run.result;
              const manual = run.job !== "seo-health";
              const when = new Date(run.ranAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
              const items = r ? [...r.findings.map((f) => ({ level: "error" as const, ...splitFinding(f) })), ...(r.warnings ?? []).map((w) => ({ level: "warning" as const, ...splitFinding(w) }))] : [];
              return (
                <Card
                  key={`${run.job}:${run.day}`}
                  title={`${when}${manual ? ` · run by ${r?.by ?? "hand"}` : " · daily check"}`}
                  aside={
                    <span className="inline-flex items-center">
                      {!r ? <Pill tone="warn">Running or stopped</Pill> : r.healthy ? <Pill tone="good">All readable ✓</Pill> : <Pill tone="bad">Problems found</Pill>}
                      {r && <HelpTip label="this result">{r.healthy ? HELP.allReadable : HELP.problems}</HelpTip>}
                    </span>
                  }
                >
                  {r ? (
                    <>
                      <p className="text-xs text-white/55">
                        {r.pagesChecked} pages opened and checked · {r.checks.filter((c) => c.ok).length} of {r.checks.length} checks passed
                      </p>
                      {items.length > 0 && (
                        <details className="mt-2" open={i === 0}>
                          <summary className="min-h-9 cursor-pointer py-1 text-sm">
                            {items.length} thing{items.length === 1 ? "" : "s"} to look at
                          </summary>
                          <ul className="mt-2 space-y-3 text-sm">
                            {items.map((f, k) => {
                              const kind = FINDING_KIND[f.check] ?? { label: f.check, help: "" };
                              const level = FINDING_LEVEL[f.level];
                              const plain = plainFinding(f.check, f.detail);
                              return (
                                <li key={k} className="grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-3">
                                  <span className="inline-flex items-center gap-1 self-start">
                                    <Tooltip content={level.help}>
                                      <button type="button" className="inline-flex cursor-help">
                                        <Pill tone={f.level === "error" ? "bad" : "warn"}>{level.label}</Pill>
                                      </button>
                                    </Tooltip>
                                    <Pill>{kind.label}</Pill>
                                    {kind.help && <HelpTip label={kind.label.toLowerCase()}>{kind.help}</HelpTip>}
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block break-words">{plain}</span>
                                    {plain !== f.detail && <span className="mt-0.5 block break-words text-xs text-white/50">For the web team: {f.detail}</span>}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </details>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-white/55">This run has no result. It is either still going or it stopped part way; the next scheduled run tries again.</p>
                  )}
                </Card>
              );
            })
          )}
        </>
      )}
    </div>
  );
}

/** " Sent to Google again automatically · 3 hours ago", from the morning job's record. */
function Resubmitted({ value, now }: { value: Indexing["resubmitted"]; now: number }) {
  if (!value?.result) return null;
  const r = value.result;
  if ("skipped" in r) return null;
  return (
    <span className={`block ${r.ok ? "" : "text-[#f0a08a]"}`}>
      {r.ok ? `Sent to Google again automatically · ${ago(value.ranAt, now)}.` : `This morning’s automatic send to Google failed (${r.error}). It tries again tomorrow, or press “Send to Google again”.`}
    </span>
  );
}

function Th({ children, help, right }: { children: string; help?: string; right?: boolean }) {
  return (
    <th className={`py-2 ${right ? "text-right" : ""}`}>
      <span className={`inline-flex items-center gap-0.5 ${right ? "justify-end" : ""}`}>
        {children}
        {help && <HelpTip label={children.toLowerCase()}>{help}</HelpTip>}
      </span>
    </th>
  );
}

function Table({ rows, label, url }: { rows: Row[]; label: string; url?: boolean }) {
  if (!rows.length) return <p className="text-sm text-white/50">No data for this period yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold text-white/55">
            <Th>{label}</Th>
            <Th right help={HELP.clicks}>
              Clicks
            </Th>
            <Th right help={HELP.shown}>
              Shown
            </Th>
            <Th right help={HELP.position}>
              Position
            </Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.07]">
          {rows.slice(0, 25).map((r) => (
            <tr key={r.keys[0]}>
              <td className="max-w-[260px] truncate py-2" title={r.keys[0]}>
                {url ? r.keys[0].replace(/^https?:\/\/[^/]+/, "") || "/" : r.keys[0]}
              </td>
              <td className="py-2 text-right tabular-nums">{n0(r.clicks)}</td>
              <td className="py-2 text-right tabular-nums">{n0(r.impressions)}</td>
              <td className="py-2 text-right tabular-nums">{r.position.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
