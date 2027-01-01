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
  return `- [${linkText(p.title) || p.slug}](${pageUrl(`/properties/${p.slug}`)}): ${facts.filter(Boolean).join(" · ")}${summary}`;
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
