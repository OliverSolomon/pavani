import { client } from "@/sanity/lib/client";
import { SITE_URL, SITE_NAME, pageUrl } from "@/lib/seo";

/**
 * /llms.txt and /llms-full.txt (llmstxt.org): a plain-markdown map of the site for ChatGPT, Claude, Perplexity and
 * Gemini, so they can describe and cite Pavani accurately. Both are built from live Sanity content and refreshed hourly
 * (and at once on a Studio publish, through the revalidate webhook).
 *
 * llms.txt is the short index: who Pavani is, how to reach them, the key pages, every listing on one line and the
 * latest insights. llms-full.txt adds each listing's and article's summary, for assistants that read the whole thing.
 */
const QUERY = `{
  "properties": *[_type=="property" && defined(slug.current)] | order(_updatedAt desc) {
    "slug": slug.current, title, shortDescription, status, details, size, propertyType, price,
    "district": district->name, "county": county->name
  },
  "posts": *[_type=="post" && defined(slug.current)] | order(publishedAt desc) {
    "slug": slug.current, title, excerpt, tldr, category, publishedAt
  },
  "districts": *[_type=="district" && defined(slug.current)] | order(name asc) { "slug": slug.current, name },
  "contact": *[_type=="contactSettings"][0]{ email, phone, address },
  "socials": *[_type=="socialSettings"][0]
}`;

interface Listing {
  slug: string;
  title?: string;
  shortDescription?: string;
  status?: string;
  details?: string;
  size?: string;
  propertyType?: string[];
  price?: { amount?: string; currency?: string } | string;
  district?: string;
  county?: string;
}

interface Post {
  slug: string;
  title?: string;
  excerpt?: string;
  tldr?: string;
  category?: string;
  publishedAt?: string;
}

interface LlmsData {
  properties?: Listing[];
  posts?: Post[];
  districts?: { slug: string; name?: string }[];
  contact?: { email?: string; phone?: string; address?: string } | null;
  socials?: Record<string, string | undefined> | null;
}

const LATEST_INSIGHTS = 20;

const SOCIAL_NAMES: Record<string, string> = {
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  twitter: "X (Twitter)",
  whatsapp: "WhatsApp",
};

const clean = (s?: string | null) => (s || "").replace(/\s+/g, " ").trim();
/** Square brackets would end a markdown link text early. */
const linkText = (s?: string | null) => clean(s).replace(/[[\]]/g, "");
const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** "From KES 25,000,000". Sanity stores "KSh"; the ISO code is what assistants quote back. */
function price(value: Listing["price"]) {
  const amount = typeof value === "object" ? value?.amount : value;
  const digits = String(amount ?? "").replace(/[^0-9.]/g, "");
  const number = Number(digits);
  if (!digits || !Number.isFinite(number) || number <= 0) return "Price on request";
  const raw = (typeof value === "object" && value?.currency) || "KES";
  const currency = /^ksh/i.test(raw) ? "KES" : raw.toUpperCase();
  return `From ${currency} ${number.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function listingLine(p: Listing, full: boolean) {
  const types = (p.propertyType ?? []).filter(Boolean).map(titleCase).join(", ") || "Property";
  const place = [clean(p.district), clean(p.county).replace(/s+county$/i, "") || "Nairobi"].filter(Boolean);
  const area = [...new Set(place.map((part) => part.toLowerCase()))].map((key) => place.find((part) => part.toLowerCase() === key)).join(", ");
  const facts = [`${types} in ${area}, Kenya`, price(p.price), clean(p.status)];
  if (full) facts.push(clean(p.details), clean(p.size));
  const summary = full && clean(p.shortDescription) ? `\n  ${clean(p.shortDescription)}` : "";
  const md = full ? ` (Markdown: ${pageUrl(`/properties/${p.slug}`)}.md)` : "";
  return `- [${linkText(p.title) || p.slug}](${pageUrl(`/properties/${p.slug}`)}): ${facts.filter(Boolean).join(" · ")}${md}${summary}`;
}

export async function buildLlmsTxt({ full = false } = {}) {
  let data: LlmsData = {};
  try {
    data = await client.fetch(QUERY);
  } catch (err) {
    console.error("[llms.txt] Sanity fetch failed:", err);
  }
  const properties = data.properties ?? [];
  const posts = data.posts ?? [];
  const districts = (data.districts ?? []).filter((d) => d.name);
  const contact = data.contact ?? {};

  // The areas named in the summary come from where the current listings actually are.
  const areas = [...new Set(properties.map((p) => clean(p.district)).filter(Boolean))];
  const areaText = areas.length
    ? areas.length > 1
      ? `${areas.slice(0, -1).join(", ")} and ${areas[areas.length - 1]}`
      : areas[0]
    : "Westlands, Kilimani, Karen, Muthaiga, Runda and Riverside";

  const L: string[] = [];
  L.push(`# ${SITE_NAME}`);
  L.push("");
  L.push(
    `> ${SITE_NAME} is a real estate agency based in Nairobi, Kenya, that sells luxury apartments, penthouses, villas and off-plan developments. ` +
      `Its current listings are in ${areaText}, and prices are in Kenyan shillings (KES) unless a listing says otherwise. ` +
      `It guides buyers in Kenya and abroad through viewings, due diligence and purchase.`
  );
  L.push("");
  L.push(
    `This file lists every property currently on ${SITE_URL}, with its area, type, asking price and page, and the latest market insights. ` +
      (full ? `It is the full version, with summaries.` : `A longer version with summaries is at ${SITE_URL}/llms-full.txt.`)
  );
  L.push("");

  L.push("## Contact");
  L.push(`- Website: ${SITE_URL}`);
  if (contact.phone) L.push(`- Phone / WhatsApp: ${clean(contact.phone)}`);
  if (contact.email) L.push(`- Email: ${clean(contact.email)}`);
  const office = clean(contact.address) || "Westlands, Nairobi";
  L.push(`- Office: ${/kenya/i.test(office) ? office : `${office}, Kenya`}`);
  L.push(`- [Contact form and viewings](${SITE_URL}/contact)`);
  const socials = Object.entries(data.socials ?? {})
    .filter(([key, value]) => !key.startsWith("_") && typeof value === "string" && /^https?:\/\//.test(value))
    .map(([key, value]) => `[${SOCIAL_NAMES[key] ?? titleCase(key)}](${value})`);
  if (socials.length) L.push(`- Social: ${socials.join(", ")}`);
  L.push("");

  L.push("## Key pages");
  L.push(`- [Luxury properties for sale in Kenya](${SITE_URL}/properties): every listing, with filters.`);
  L.push(`- [Off-plan properties](${SITE_URL}/properties/off-plan): new developments sold before completion.`);
  L.push(`- [Ongoing developments](${SITE_URL}/properties/on-going): properties under construction.`);
  L.push(`- [Ready properties](${SITE_URL}/properties/ready): completed, move-in-ready homes.`);
  L.push(`- [Neighbourhoods](${SITE_URL}/neighborhoods): guides to the areas Pavani sells in.`);
  L.push(`- [Insights](${SITE_URL}/insights): Kenya property market commentary.`);
  L.push(`- [About](${SITE_URL}/about): the agency and its team.`);
  L.push(`- [Contact](${SITE_URL}/contact): enquiries and private viewings.`);
  L.push(`- [Sitemap](${SITE_URL}/sitemap.xml)`);
  L.push(`- Every listing also has a Markdown copy: add .md to its address, for example ${properties[0] ? `${pageUrl(`/properties/${properties[0].slug}`)}.md` : `${SITE_URL}/properties/<slug>.md`}`);
  L.push("");

  L.push("## Listings");
  if (properties.length) for (const p of properties) L.push(listingLine(p, full));
  else L.push(`- See ${SITE_URL}/properties for the current listings.`);
  L.push("");

  if (districts.length) {
    L.push("## Neighbourhoods");
    for (const d of districts) L.push(`- [${linkText(d.name)}](${pageUrl(`/neighborhoods/${d.slug}`)})`);
    L.push("");
  }

  const shownPosts = full ? posts : posts.slice(0, LATEST_INSIGHTS);
  if (shownPosts.length) {
    L.push(full ? "## Insights" : "## Latest insights");
    for (const p of shownPosts) {
      const date = p.publishedAt ? ` (${p.publishedAt.slice(0, 10)})` : "";
      const summary = clean(full ? p.tldr || p.excerpt : p.excerpt);
      L.push(`- [${linkText(p.title) || p.slug}](${pageUrl(`/insights/${p.slug}`)})${date}${summary ? `: ${summary}` : ""}`);
    }
    L.push("");
  }

  return L.join("\n");
}

export function llmsResponse(body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

const LISTING_QUERY = `{
  "p": *[_type=="property" && slug.current == $slug && !(_id in path("drafts.**"))][0]{
    "slug": slug.current, title, buildingName, shortDescription, longDescription, status, details, size, yearBuilt,
    propertyType, price, amenities, otherAmenities, "street": street->name, _updatedAt,
    "district": district->name, "county": county->name
  },
  "contact": *[_type=="contactSettings"][0]{ email, phone, address }
}`;

/** Portable Text or plain text as plain paragraphs. */
function plainText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return "";
  return value
    .map((block) => (block && typeof block === "object" && Array.isArray((block as { children?: unknown[] }).children) ? ((block as { children: { text?: string }[] }).children.map((c) => c.text ?? "").join("")) : ""))
    .filter((text) => text.trim())
    .join("\n\n");
}

const amenityName = (value: string) =>
  value.replace(/^(security|utility|access|leisure|community|interior|outdoor|service)-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * One listing as a whole Markdown page for AI assistants, served at /properties/<slug>.md. Null when it is not live.
 */
export async function buildListingMarkdown(slug: string): Promise<string | null> {
  let data: { p?: (Listing & { buildingName?: string; longDescription?: unknown; yearBuilt?: string | number; amenities?: string[]; otherAmenities?: string[]; street?: string; _updatedAt?: string }) | null; contact?: LlmsData["contact"] } = {};
  try {
    data = await client.fetch(LISTING_QUERY, { slug });
  } catch (err) {
    console.error("[listing.md] Sanity fetch failed:", err);
    throw err;
  }
  const p = data.p;
  if (!p) return null;
  const contact = data.contact ?? {};
  const types = (p.propertyType ?? []).filter(Boolean).map(titleCase).join(", ") || "Property";
  const area = [clean(p.district), "Nairobi"].filter(Boolean).join(", ");
  const features = [...(p.amenities ?? []).map(amenityName), ...(p.otherAmenities ?? []).map(clean)].filter(Boolean);
  const description = plainText(p.longDescription) || clean(p.shortDescription);
  const page = pageUrl(`/properties/${p.slug}`);
  const L: string[] = [
    `# ${clean(p.title) || p.slug}`,
    "",
    `> ${types} in ${area}, Kenya. ${price(p.price)}.${clean(p.status) ? ` ${clean(p.status)}.` : ""}${clean(p.details) ? ` ${clean(p.details)}.` : ""} Listed by ${SITE_NAME}.`,
    "",
    "## Facts",
    "",
    `- Type: ${types}`,
    `- Asking price: ${price(p.price)}`,
    ...(clean(p.status) ? [`- Project status: ${clean(p.status)}`] : []),
    ...(clean(p.details) ? [`- Bedrooms and bathrooms: ${clean(p.details)}`] : []),
    ...(clean(p.size) ? [`- Size: ${clean(p.size)}`] : []),
    ...(p.yearBuilt ? [`- Completion: ${clean(String(p.yearBuilt))}`] : []),
    ...(clean(p.buildingName) ? [`- Development: ${clean(p.buildingName)}`] : []),
    `- Location: ${[clean(p.street), area].filter(Boolean).join(", ")}, Kenya`,
    ...(p._updatedAt ? [`- Last updated: ${p._updatedAt.slice(0, 10)}`] : []),
    `- Web page: ${page}`,
    "",
    ...(features.length ? ["## Features", "", ...features.slice(0, 40).map((f) => `- ${f}`), ""] : []),
    ...(description ? ["## Description", "", description, ""] : []),
    "## Enquire",
    "",
    `- Website: ${SITE_URL}`,
    ...(contact.phone ? [`- Phone / WhatsApp: ${clean(contact.phone)}`] : []),
    ...(contact.email ? [`- Email: ${clean(contact.email)}`] : []),
    `- Private viewings and enquiries: ${SITE_URL}/contact`,
    "",
  ];
  return L.join("\n").replace(/\n{3,}/g, "\n\n");
}

/**
 * A Markdown copy of a page. Not noindex: AI search crawlers may honour it and skip the file. It names the HTML page
 * as canonical instead, so search engines list the page, not the copy.
 */
export function markdownResponse(body: string, canonical: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
      Link: `<${canonical}>; rel="canonical"`,
    },
  });
}
