/**
 * Daily crawl health check: the things that, when they break, quietly drop the site out of Google, Bing and the AI
 * answer engines. Search Console reports them days later; this finds them the same morning.
 *
 *  · sitemap.xml is well formed (one bare "&" once made Google read 0 pages), and every URL is on this host
 *  · robots.txt does not block the site or the listings for *, Googlebot or Bingbot
 *  · a sample of pages, always including the 10 newest listings, answer 200 without a redirect, are not noindex,
 *    and name themselves as canonical
 *  · the old spam URLs (/shopping/...) still answer 410 Gone
 *  · every JSON-LD block on those pages parses (a broken one is ignored whole), and the known types carry the fields
 *    Google and AI assistants rely on (missing fields and sitemap URLs with no <lastmod> are warnings: they weaken
 *    results but do not stop a page being found, so they never fail the check or alert anyone)
 *
 * Self-contained on purpose (no "@/" imports, no Next.js): the scheduled job (lib/seoHealthJob.ts) and
 * `npm run seo:check <base-url>` (scripts/seo-check.mjs, run by Node directly) share it.
 */

export interface SeoCheck {
  name: string;
  ok: boolean;
  findings: string[];
  /** Worth a look, but nothing that stops pages being found. Never fails the check. */
  warnings?: string[];
}

export interface SeoHealthReport {
  ok: boolean;
  base: string;
  at: string;
  checks: SeoCheck[];
  /** Every finding, prefixed with its check, for notifications and logs. */
  findings: string[];
  /** Every warning, prefixed the same way. */
  warnings: string[];
  pagesChecked: number;
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
}

const USER_AGENT = "Mozilla/5.0 (compatible; PavaniCrawlCheck/1.0)";
const TIMEOUT_MS = 10_000;
const PAGE_SAMPLE = 40;
const NEWEST_LISTINGS = 10;
const CONCURRENCY = 10;

/** Status pages that live under /properties/ but are not listings. */
const NOT_LISTINGS = new Set(["off-plan", "on-going", "ready"]);

const BARE_AMPERSAND = /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;)/;

async function get(url: string, accept = "text/html") {
  return fetch(url, {
    redirect: "manual",
    headers: { "User-Agent": USER_AGENT, Accept: accept },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
}

const reason = (error: unknown) =>
  error instanceof Error ? (error.name === "TimeoutError" ? `timed out after ${TIMEOUT_MS / 1000}s` : error.message) : String(error);

const decodeEntities = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");

/** A URL in one comparable form: decoded path, no trailing slash, no fragment. */
function comparable(url: string) {
  try {
    const parsed = new URL(url);
    let path = parsed.pathname;
    try {
      path = decodeURI(path);
    } catch {
      // keep as is
    }
    return `${parsed.protocol}//${parsed.host}${path.replace(/\/+$/, "")}${parsed.search}`;
  } catch {
    return url.trim();
  }
}

/* ───────────────────────────── sitemap.xml ───────────────────────────── */

async function checkSitemap(base: string): Promise<{ check: SeoCheck; entries: SitemapEntry[] }> {
  const findings: string[] = [];
  const warnings: string[] = [];
  const entries: SitemapEntry[] = [];
  const url = `${base}/sitemap.xml`;
  try {
    const response = await get(url, "application/xml");
    if (response.status !== 200) {
      findings.push(`${url} answered ${response.status}${response.headers.get("location") ? ` → ${response.headers.get("location")}` : ""}, not 200`);
      return { check: { name: "sitemap", ok: false, findings }, entries };
    }
    const xml = await response.text();
    if (!/<urlset[\s>]/.test(xml)) findings.push("sitemap.xml has no <urlset> element");

    const bare = xml.match(BARE_AMPERSAND);
    if (bare && bare.index !== undefined) {
      const context = xml.slice(Math.max(0, bare.index - 60), bare.index + 20).replace(/\s+/g, " ");
      findings.push(`sitemap.xml has an unescaped "&", so it is not valid XML and Google reads none of it: …${context}…`);
    }

    const urlCount = (xml.match(/<url>/g) || []).length;
    const closeCount = (xml.match(/<\/url>/g) || []).length;
    const locCount = (xml.match(/<loc>/g) || []).length;
    if (urlCount !== locCount || urlCount !== closeCount) {
      findings.push(`sitemap.xml has ${urlCount} <url> and ${closeCount} </url> but ${locCount} <loc>; they should match`);
    }
    if (!urlCount) findings.push("sitemap.xml lists no pages");

    const host = new URL(base).host;
    const offHost: string[] = [];
    const spaced: string[] = [];
    for (const block of xml.match(/<url>[\s\S]*?<\/url>/g) || []) {
      const rawLoc = block.match(/<loc>([\s\S]*?)<\/loc>/)?.[1] ?? "";
      const lastmod = block.match(/<lastmod>([\s\S]*?)<\/lastmod>/)?.[1]?.trim();
      if (/\s/.test(rawLoc.trim()) || rawLoc !== rawLoc.trim()) spaced.push(rawLoc);
      const loc = decodeEntities(rawLoc.trim());
      try {
        if (new URL(loc).host !== host) offHost.push(loc);
      } catch {
        offHost.push(loc || "(empty)");
      }
      entries.push({ loc, lastmod });
    }
    if (offHost.length) findings.push(`${offHost.length} sitemap URL(s) not on ${host}: ${offHost.slice(0, 5).join(", ")}`);
    if (spaced.length) findings.push(`${spaced.length} sitemap URL(s) contain spaces: ${spaced.slice(0, 5).map((s) => JSON.stringify(s)).join(", ")}`);
    const undated = entries.filter((entry) => !entry.lastmod);
    if (undated.length) warnings.push(`${undated.length} sitemap URL(s) have no <lastmod> date, so search engines cannot tell when they changed: ${undated.slice(0, 3).map((e) => e.loc).join(", ")}`);
  } catch (error) {
    findings.push(`Could not fetch ${url}: ${reason(error)}`);
  }
  return { check: { name: "sitemap", ok: !findings.length, findings, warnings }, entries };
}

/* ───────────────────────────── robots.txt ───────────────────────────── */

interface RobotsGroup {
  agents: string[];
  allow: string[];
  disallow: string[];
}

function parseRobots(text: string) {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], allow: [], disallow: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === "sitemap") sitemaps.push(value);
    else if (current && field === "allow" && value) current.allow.push(value);
    else if (current && field === "disallow" && value) current.disallow.push(value);
  }
  return { groups, sitemaps };
}

/** The group a crawler obeys: the one naming it (longest match wins), else "*". */
function groupFor(groups: RobotsGroup[], agent: string) {
  const name = agent.toLowerCase();
  let best: RobotsGroup | null = null;
  let bestLength = 0;
  for (const group of groups) {
    for (const token of group.agents) {
      if (token !== "*" && name.startsWith(token) && token.length > bestLength) {
        best = group;
        bestLength = token.length;
      }
    }
  }
  return best ?? groups.find((group) => group.agents.includes("*")) ?? null;
}

function ruleMatches(rule: string, path: string) {
  const pattern = rule
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\\\$$/, "$");
  return new RegExp(`^${pattern}`).test(path);
}

/** Google's rule: the longest matching rule wins, and Allow wins a tie. */
function blocked(group: RobotsGroup, path: string) {
  const longest = (rules: string[]) => Math.max(-1, ...rules.filter((rule) => ruleMatches(rule, path)).map((rule) => rule.length));
  return longest(group.disallow) > longest(group.allow);
}

async function checkRobots(base: string): Promise<SeoCheck> {
  const findings: string[] = [];
  const url = `${base}/robots.txt`;
  try {
    const response = await get(url, "text/plain");
    if (response.status !== 200) {
      findings.push(`${url} answered ${response.status}, not 200`);
    } else {
      const { groups, sitemaps } = parseRobots(await response.text());
      for (const agent of ["*", "Googlebot", "Bingbot"]) {
        const group = groupFor(groups, agent);
        if (!group) continue;
        for (const path of ["/", "/properties", "/properties/example-listing"]) {
          if (blocked(group, path)) findings.push(`robots.txt blocks ${path} for ${agent}`);
        }
      }
      if (!sitemaps.some((line) => line.startsWith(`${base}/sitemap.xml`))) {
        findings.push(`robots.txt has no "Sitemap: ${base}/sitemap.xml" line`);
      }
    }
  } catch (error) {
    findings.push(`Could not fetch ${url}: ${reason(error)}`);
  }
  return { name: "robots", ok: !findings.length, findings };
}

/* ───────────────────────────── pages ───────────────────────────── */

/** The 10 newest listings, then the home page, then a shuffled mix of the rest, up to 40. */
function samplePages(base: string, entries: SitemapEntry[]) {
  const isListing = (entry: SitemapEntry) => {
    const match = new URL(entry.loc).pathname.match(/^\/properties\/([^/]+)\/?$/);
    return !!match && !NOT_LISTINGS.has(match[1]);
  };
  const time = (entry: SitemapEntry) => (entry.lastmod ? Date.parse(entry.lastmod) || 0 : 0);
  const valid = entries.filter((entry) => {
    try {
      return new URL(entry.loc).host === new URL(base).host;
    } catch {
      return false;
    }
  });
  const newest = valid.filter(isListing).sort((a, b) => time(b) - time(a)).slice(0, NEWEST_LISTINGS);
  const chosen = new Set(newest.map((entry) => entry.loc));
  const home = valid.find((entry) => comparable(entry.loc) === comparable(base));
  if (home) chosen.add(home.loc);
  const rest = valid.filter((entry) => !chosen.has(entry.loc));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  for (const entry of rest) {
    if (chosen.size >= PAGE_SAMPLE) break;
    chosen.add(entry.loc);
  }
  return [...chosen];
}

function attribute(tag: string, name: string) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v !== undefined);
}

/* ───────────────────────────── structured data ───────────────────────────── */

type Ld = Record<string, unknown>;
/** The fields each schema.org type on the site must carry for Google rich results and AI answers. */
const REQUIRED: Record<string, string[]> = {
  RealEstateAgent: ["name", "url", "address", "telephone"],
  Organization: ["name", "url"],
  WebSite: ["name", "url"],
  RealEstateListing: ["name", "url", "image"],
  Product: ["name", "image"],
  Offer: ["price", "priceCurrency"],
  BlogPosting: ["headline", "datePublished", "dateModified", "author", "image"],
  Article: ["headline", "datePublished", "author"],
  BreadcrumbList: ["itemListElement"],
  ItemList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Answer: ["text"],
  Place: ["name"],
};

/**
 * Every JSON-LD block on a page must parse (a broken one is ignored whole by Google): that is an error. Each known type
 * missing a field it needs is a warning. Nested objects with their own @type are checked too.
 */
export function structuredDataProblems(html: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings = new Set<string>();
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const obj = node as Ld;
    for (const type of ([] as unknown[]).concat(obj["@type"] ?? [])) {
      for (const field of REQUIRED[String(type)] ?? []) {
        const value = obj[field];
        if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) warnings.add(`${type} structured data has no "${field}"`);
      }
    }
    for (const [key, value] of Object.entries(obj)) if (key !== "@context") visit(value);
  };
  for (const raw of blocks) {
    try {
      visit(JSON.parse(raw));
    } catch {
      errors.push("a JSON-LD block is not valid JSON, so search engines ignore it");
    }
  }
  return { errors, warnings: [...warnings] };
}

interface PageResult {
  problems: string[];
  data: { errors: string[]; warnings: string[] };
}

async function checkPage(url: string): Promise<PageResult> {
  const problems: string[] = [];
  const none = { errors: [], warnings: [] };
  let response: Response;
  try {
    response = await get(url);
  } catch (error) {
    return { problems: [`${url}: ${reason(error)}`], data: none };
  }
  if (response.status !== 200) {
    const location = response.headers.get("location");
    return { problems: [`${url} answered ${response.status}${location ? ` → ${location}` : ""}, not 200`], data: none };
  }
  const header = response.headers.get("x-robots-tag");
  if (header && /noindex|none/i.test(header)) problems.push(`${url} sends X-Robots-Tag: ${header}`);

  const html = await response.text();
  const canonicals: string[] = [];
  for (const tag of html.match(/<(meta|link)\b[^>]*>/gi) || []) {
    const lower = tag.toLowerCase();
    if (lower.startsWith("<meta")) {
      const name = attribute(tag, "name")?.toLowerCase();
      const content = attribute(tag, "content") ?? "";
      if ((name === "robots" || name === "googlebot" || name === "bingbot") && /noindex|none/i.test(content)) {
        problems.push(`${url} has <meta name="${name}" content="${content}">`);
      }
    } else if (attribute(tag, "rel")?.toLowerCase() === "canonical") {
      const href = attribute(tag, "href");
      if (href) canonicals.push(new URL(decodeEntities(href), url).href);
    }
  }
  const distinct = [...new Set(canonicals.map(comparable))];
  if (!distinct.length) problems.push(`${url} has no canonical link`);
  else if (distinct.length > 1) problems.push(`${url} has ${distinct.length} different canonicals: ${distinct.join(", ")}`);
  else if (distinct[0] !== comparable(url)) problems.push(`${url} names a different canonical: ${canonicals[0]}`);
  const data = structuredDataProblems(html);
  return { problems, data: { errors: data.errors.map((e) => `${url}: ${e}`), warnings: data.warnings.map((w) => `${url}: ${w}`) } };
}

async function checkPages(urls: string[]): Promise<SeoCheck[]> {
  const findings: string[] = [];
  const dataErrors: string[] = [];
  const dataWarnings: string[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, urls.length) }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        const result = await checkPage(url);
        findings.push(...result.problems);
        dataErrors.push(...result.data.errors);
        dataWarnings.push(...result.data.warnings);
      }
    })
  );
  return [
    { name: "pages", ok: !findings.length, findings },
    { name: "structured-data", ok: !dataErrors.length, findings: dataErrors, warnings: dataWarnings.slice(0, 40) },
  ];
}

/* ───────────────────────────── spam URLs ───────────────────────────── */

async function checkGone(base: string): Promise<SeoCheck> {
  const url = `${base}/shopping/123.htm`;
  try {
    const response = await get(url);
    if (response.status === 410) return { name: "spam-urls", ok: true, findings: [] };
    return { name: "spam-urls", ok: false, findings: [`${url} answered ${response.status}, not 410 Gone; Google will keep crawling the old spam URLs`] };
  } catch (error) {
    return { name: "spam-urls", ok: false, findings: [`Could not fetch ${url}: ${reason(error)}`] };
  }
}

/* ───────────────────────────── run ───────────────────────────── */

export async function runSeoHealth(baseUrl: string): Promise<SeoHealthReport> {
  const base = baseUrl.replace(/\/+$/, "");
  const [{ check: sitemap, entries }, robots, gone] = await Promise.all([checkSitemap(base), checkRobots(base), checkGone(base)]);
  const sample = entries.length ? samplePages(base, entries) : [base];
  const pages = await checkPages(sample);
  const checks = [sitemap, robots, ...pages, gone];
  const findings = checks.flatMap((check) => check.findings.map((finding) => `[${check.name}] ${finding}`));
  const warnings = checks.flatMap((check) => (check.warnings ?? []).map((warning) => `[${check.name}] ${warning}`));
  return { ok: !findings.length, base, at: new Date().toISOString(), checks, findings, warnings, pagesChecked: sample.length };
}
