/**
 * Plain words for what Google, Bing and the daily site check report, for the sales and marketing team rather than SEO people.
 * Each status gets a short label, a tone for its pill, and a one- or two-sentence explanation with what to do.
 * Anything not recognised falls back to Google's own wording.
 */

export type Tone = "good" | "warn" | "bad" | "neutral";
export type Plain = { label: string; tone: Tone; help: string };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‐-―]/g, "-")
    .replace(/[‘’“”'"]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const GOOGLE: [RegExp, Plain][] = [
  [/^submitted and indexed$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do." }],
  [/^indexed, not submitted in sitemap$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search, though Google found it by itself rather than from our site list. Nothing to do." }],
  [/^indexed, though blocked by robots/, { label: "On Google, but partly blocked", tone: "warn", help: "The page is in Google, but the site’s access rules stop Google reading it, so its search result may look bare. Tell the web team." }],
  [/^crawled - currently not indexed$/, { label: "Google visited but hasn’t listed it yet", tone: "warn", help: "Google has read the page but chose not to show it in search for now. This often sorts itself out within a few weeks. A fuller description and good photos help." }],
  [/^discovered - currently not indexed$/, { label: "Google knows about it, will visit later", tone: "warn", help: "Google has the address in its queue but hasn’t read the page yet. This is normal for new pages; give it a few days." }],
  [/^url is unknown to google$/, { label: "Google hasn’t found it yet", tone: "warn", help: "Google has no record of this page yet. It will usually find it from our site list within a few days. If it’s been longer than a week, tell the web team." }],
  [/noindex/, { label: "Hidden from Google on purpose", tone: "neutral", help: "The page asks Google to leave it out of search results. That’s right for drafts and private pages; if this listing should be public, tell the web team." }],
  [/^blocked by robots/, { label: "Google is told not to read it", tone: "bad", help: "The site’s access rules stop Google reading this page, so it can’t appear in search. Tell the web team." }],
  [/^page with redirect$/, { label: "Forwards to another page", tone: "neutral", help: "This address sends visitors on to a different page, so Google lists that page instead. Fine if the listing moved; otherwise tell the web team." }],
  [/^redirect error$/, { label: "Broken forwarding", tone: "bad", help: "The page forwards somewhere that doesn’t work, so Google gave up. Tell the web team." }],
  [/^not found \(404\)$/, { label: "Page not found", tone: "bad", help: "When Google last tried, this page didn’t exist. If it loads now, ask Bing and Google to look again; otherwise check the listing is published." }],
  [/^soft 404$/, { label: "Looks empty to Google", tone: "warn", help: "The page opens but Google thinks it has no real content, like an empty page. Add a description and photos, then check again." }],
  [/^duplicate, google chose different canonical/, { label: "Google prefers a similar page", tone: "warn", help: "Google thinks this page is a copy of another one and shows that one instead. Make the title and description clearly different from similar listings." }],
  [/^duplicate without user-selected canonical$/, { label: "Looks like a copy of another page", tone: "warn", help: "Google sees this page as a near-copy of another and shows only one of them. Make the title and description clearly different." }],
  [/^duplicate, submitted url not selected as canonical$/, { label: "Google prefers a similar page", tone: "warn", help: "Google thinks this page is a copy of another one and shows that one instead. Make the title and description clearly different from similar listings." }],
  [/^alternate page with proper canonical/, { label: "Another version is listed instead", tone: "neutral", help: "This is another version of a page that Google already shows (for example, the same page in another language). Nothing to do." }],
  [/server error|5xx/, { label: "Site error when Google visited", tone: "bad", help: "The website didn’t respond properly when Google visited. If the page loads now, check again in a day; if it keeps happening, tell the web team." }],
  [/unauthorized|401|forbidden|403|4xx/, { label: "Google was turned away", tone: "bad", help: "The page refused Google’s visit, so it can’t appear in search. Tell the web team." }],
  [/removal tool/, { label: "Removed from Google on request", tone: "neutral", help: "Someone asked Google to hide this page for now. Ask in Search Console if it should come back." }],
  [/^url is on google$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do." }],
  [/^url is not on google$/, { label: "Not on Google", tone: "warn", help: "This page isn’t in Google search yet. New pages usually take a few days." }],
];

/** Google's coverageState (or, failing that, its verdict) in plain words. */
export function plainGoogle(coverageState?: string, verdict?: string): Plain & { raw: string } {
  const raw = coverageState || verdict || "";
  const n = norm(raw);
  for (const [test, plain] of GOOGLE) if (test.test(n)) return { ...plain, raw };
  if (verdict === "PASS") return { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do.", raw };
  if (verdict === "FAIL") return { label: raw || "Google has a problem with it", tone: "bad", help: "Google reports a problem with this page. Open the full report in Google for details, or tell the web team.", raw };
  return { label: raw || "Google didn’t say", tone: "warn", help: "Google’s answer isn’t one we recognise. Open the full report in Google for details.", raw };
}

/** What each part of the daily site check is about (the check names in lib/seoHealth.ts). */
export const FINDING_KIND: Record<string, { label: string; help: string }> = {
  sitemap: { label: "Site list", help: "The sitemap: the list of every page we ask search engines to read. A problem here can hide many pages at once." },
  robots: { label: "Access rules", help: "robots.txt: a small file telling search engines and AI assistants which parts of the site they may read." },
  pages: { label: "Page", help: "One page that search engines or AI assistants couldn’t read properly." },
  "spam-urls": { label: "Old spam addresses", help: "Addresses from the site’s hacked past (/shopping/…) must answer “gone for good”, so Google stops visiting them." },
  "structured-data": { label: "Page details for Google", help: "The hidden description (JSON-LD) that tells Google and AI assistants what a page is: the agency, a listing, an article. It powers rich results and AI answers." },
};

export const FINDING_LEVEL = {
  error: { label: "Needs fixing", help: "This stops pages being found on Google, Bing or AI assistants. Pass it to the web team." },
  warning: { label: "Worth a look", help: "Pages can still be found, but this makes them weaker in search results." },
};

/** "[pages] https://… has no canonical link" → its check and its detail. Findings without a prefix count as pages. */
export function splitFinding(finding: string): { check: string; detail: string } {
  const match = finding.match(/^\[([a-z-]+)\]\s*([\s\S]*)$/);
  return match ? { check: match[1], detail: match[2] } : { check: "pages", detail: finding };
}

/** One finding from the daily site check, as a plain sentence. The original wording is kept as the detail. */
export function plainFinding(check: string, detail: string): string {
  const d = detail;
  if (check === "sitemap") {
    if (/unescaped "&"|not valid XML/i.test(d)) return "The site list is broken, so Google stops reading it and misses every page in it.";
    if (/lists no pages/i.test(d)) return "The site list is empty, so search engines aren’t told about any pages.";
    if (/no <urlset>|<loc>; they should match/i.test(d)) return "The site list is not in the shape search engines expect, so some pages may be missed.";
    if (/not on /i.test(d)) return "Some pages in the site list point at a different web address.";
    if (/spaces/i.test(d)) return "Some page addresses in the site list contain spaces, which search engines can’t follow.";
    if (/no <lastmod>/i.test(d)) return "Some pages in the site list have no “last changed” date, so search engines can’t tell what’s new.";
    if (/could not fetch/i.test(d)) return "The site list couldn’t be opened during the check. Often a short outage; if it repeats, tell the web team.";
    if (/answered \d+/i.test(d)) return "The site list didn’t open when search engines asked for it.";
  }
  if (check === "robots") {
    if (/blocks/i.test(d)) return "The access rules tell search engines or AI assistants to stay away from part of the site.";
    if (/no "Sitemap:/i.test(d)) return "The access rules don’t mention the site list. Pages can still be found, just more slowly.";
    if (/could not fetch/i.test(d)) return "The access rules file couldn’t be opened during the check. If it repeats, tell the web team.";
    if (/answered \d+/i.test(d)) return "The access rules file didn’t open when search engines asked for it.";
  }
  if (check === "spam-urls") {
    if (/not 410/i.test(d)) return "The old spam addresses no longer say “gone for good”, so Google may keep visiting them.";
    if (/could not fetch/i.test(d)) return "The old spam addresses couldn’t be checked. If it repeats, tell the web team.";
  }
  if (check === "structured-data") {
    if (/not valid JSON/i.test(d)) return "The page’s hidden details for Google are broken, so Google ignores them.";
    const field = d.match(/(\w+) structured data has no "(\w+)"/);
    if (field) return `The page’s ${field[1]} details for Google are missing “${field[2]}”.`;
  }
  if (check === "pages") {
    const code = d.match(/answered (\d+)/);
    if (code && /^3/.test(code[1])) return "This page forwards to another address. The site list should only contain final addresses.";
    if (/noindex|X-Robots-Tag/i.test(d)) return "This page tells search engines to leave it out of results.";
    if (/no canonical/i.test(d)) return "This page doesn’t say which address is its main one.";
    if (/different canonical/i.test(d)) return "This page says its main address is somewhere else (or gives several), so search engines may ignore it.";
    if (code) return code[1] === "404" ? "This page wasn’t found (it may have been unpublished or renamed)." : `This page didn’t open (error ${code[1]}).`;
    if (/timed out|fetch failed|: /i.test(d)) return "This page didn’t open during the check. If it keeps happening, tell the web team.";
  }
  return d;
}

/** Google Analytics' channel names in plain words. */
const CHANNELS: Record<string, string> = {
  "organic search": "Search engines (free results)",
  "paid search": "Search ads",
  direct: "Typed the address or a saved link",
  referral: "Links on other websites",
  "organic social": "Social media posts",
  "paid social": "Social media ads",
  email: "Email",
  "organic shopping": "Shopping results",
  "organic video": "Video sites",
  display: "Display ads",
  unassigned: "Unknown",
  "cross-network": "Google Ads across several networks",
  sms: "Text messages",
};
export const plainChannel = (name: string) => CHANNELS[name.toLowerCase()] ?? name;

/** "just now", "5 min ago", "3 hours ago", "yesterday", or a date. `now` of 0 means not known yet (before hydration). */
export function ago(iso: string | null | undefined, now: number): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!now) return new Date(iso).toLocaleDateString("en-GB");
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hour${Math.floor(s / 3600) === 1 ? "" : "s"} ago`;
  if (s < 172800) return "yesterday";
  if (s < 604800) return `${Math.floor(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
