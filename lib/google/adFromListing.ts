import type { AdListing, AdPost } from "@/lib/google/listings";
import { SITE_NAME, SITE_URL } from "@/lib/seo";

/**
 * A first draft of a Search ad for a Pavani listing: headlines (≤30 characters), descriptions (≤90), display paths and
 * the keywords people looking for luxury apartments, villas and off-plan homes in Nairobi type. Staff edit it before
 * it goes anywhere; nothing is sent from here.
 *
 * A listing without a price (price on request) never gets an invented figure: the copy invites them to ask instead.
 */
const fit = (text: string, max: number) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : "";
};
const DANGLING = /^(a|an|the|and|or|of|with|across|in|on|at|to|for|by|from|its|their|our)$/i;
/** Shortens at a word boundary, so a long sentence becomes a usable description instead of being dropped. */
const clip = (text: string, max: number) => {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // Never end on a dangling little word ("…views across the.").
  const words = (space > 0 ? cut.slice(0, space) : cut).split(" ");
  while (words.length > 3 && DANGLING.test(words[words.length - 1])) words.pop();
  return `${words.join(" ").replace(/[,;:.\s-]+$/, "")}.`;
};
/** Drops blanks and repeats, ignoring case (Google rejects headlines that differ only in case). */
const unique = (items: string[]) => {
  const seen = new Set<string>();
  return items
    .map((s) => s.trim())
    .filter((s) => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Keywords may only hold letters, digits and a little punctuation. */
const keyword = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s'&.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
const slugPart = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 15);

const TYPES: Record<string, [string, string]> = {
  penthouse: ["Penthouse", "Penthouses"],
  apartment: ["Apartment", "Apartments"],
  villa: ["Villa", "Villas"],
  townhouse: ["Townhouse", "Townhouses"],
  commercial: ["Commercial Space", "Commercial Spaces"],
  land: ["Land", "Land"],
  ranch: ["Ranch", "Ranches"],
  farm: ["Farm", "Farms"],
};

/** "KSh 52.5M", "USD 1.25M": short enough for a headline. */
function shortPrice(amount: number, currency: string) {
  const code = /^ksh|^kes/i.test(currency) ? "KSh" : currency.toUpperCase();
  const [value, unit] = amount >= 1e9 ? [amount / 1e9, "B"] : amount >= 1e6 ? [amount / 1e6, "M"] : amount >= 1e3 ? [amount / 1e3, "K"] : [amount, ""];
  // Rounded down, never up: "From KSh 1.25M" must not read higher than the real price.
  const shown = value >= 100 ? Math.floor(value).toString() : String(Math.floor(value * 100 + 1e-6) / 100);
  return `${code} ${shown}${unit}`;
}

export function adDraftFromListing(p: AdListing, brand = SITE_NAME) {
  const [type, typePlural] = TYPES[p.propertyTypes.find((t) => TYPES[t] && t !== "commercial") ?? p.propertyTypes[0] ?? ""] ?? ["Home", "Homes"];
  const beds = Number(p.details?.match(/(\d+)\s*(?:BR|BD|bed)/i)?.[1]) || null;
  const baths = Number(p.details?.match(/(\d+)\s*(?:BA|bath)/i)?.[1]) || null;
  const city = p.county?.replace(/\s+county$/i, "") || "Nairobi";
  const area = p.district || city;
  const place = area.toLowerCase() === city.toLowerCase() ? area : `${area}, ${city}`;
  const status = (p.status ?? "").toLowerCase();
  const offPlan = status.startsWith("off");
  const building = status.startsWith("on");
  const ready = status === "ready";
  const price = p.priceAmount ? shortPrice(p.priceAmount, p.currency) : null;
  const landLike = ["land", "farm", "ranch"].includes(p.propertyTypes[0] ?? "");

  const url = new URL(`/properties/${p.slug}`, SITE_URL);
  url.searchParams.set("utm_source", "google");
  url.searchParams.set("utm_medium", "cpc");
  url.searchParams.set("utm_campaign", p.slug);

  const headlines = unique(
    [
      beds ? fit(`${beds}-Bed ${type} in ${area}`, 30) : "",
      fit(`Luxury ${type} in ${area}`, 30),
      fit(`Luxury ${typePlural} ${area}`, 30),
      fit(p.title, 30),
      p.buildingName ? fit(p.buildingName, 30) : "",
      area !== city ? fit(`${area}, ${city}`, 30) : "",
      price ? fit(`From ${price}`, 30) : "Ask for Prices & Floor Plans",
      offPlan ? "Off-Plan with Payment Plans" : building ? "Construction Under Way" : ready ? "Ready to Move In" : "",
      offPlan ? fit(`Buy Off-Plan in ${area}`, 30) : "",
      beds && baths ? fit(`${beds} Bed, ${baths} Bath`, 30) : "",
      p.size ? fit(`Approx. ${p.size}`, 30) : "",
      fit(brand, 30),
      "Book a Private Viewing",
      "Luxury Homes in Nairobi",
      "Talk to a Pavani Advisor",
    ].filter((h) => h && h.length <= 30),
  ).slice(0, 15);

  const size = [beds ? `${beds}-bedroom` : "", type.toLowerCase()].filter(Boolean).join(" ");
  const descriptions = unique(
    [
      clip(`${capital(size)} in ${place}${p.size ? `, ${p.size}` : ""}. ${price ? `From ${price}.` : "Price on request."}`, 90),
      clip(
        offPlan
          ? `Off-plan ${typePlural.toLowerCase()} in ${area} with flexible payment plans. Ask for the brochure.`
          : building
            ? `Under construction in ${area}. Reserve early and ask about payment plans.`
            : `Book a private viewing in ${area} with ${brand}.`,
        90,
      ),
      price ? "" : clip("Ask us for prices, floor plans and a private viewing. We reply on WhatsApp.", 90),
      p.summary ? clip(p.summary, 90) : "",
      clip(`Luxury apartments, villas and off-plan homes across Nairobi. Talk to ${brand}.`, 90),
    ].filter((d) => d.length >= 25 && d.length <= 90),
  ).slice(0, 4);

  const areaWord = area.toLowerCase();
  const plural = typePlural.toLowerCase();
  const keywords = unique(
    [
      beds ? `${beds} bedroom ${type.toLowerCase()} ${areaWord}` : "",
      `${plural} for sale in ${areaWord}`,
      `${areaWord} ${plural} for sale`,
      landLike ? "" : `luxury ${plural} ${areaWord}`,
      landLike ? "" : `luxury ${plural} for sale nairobi`,
      offPlan || building ? `off plan ${plural} ${areaWord}` : "",
      offPlan || building ? `off plan ${plural} nairobi` : "",
      p.buildingName ? p.buildingName : "",
      p.buildingName ? `${p.buildingName} ${areaWord}` : "",
    ].map(keyword),
  ).map((text) => ({ text, matchType: "PHRASE" as const }));

  // Pavani sells; searches for rentals, jobs or cheap units waste the budget. Land words stay for land listings.
  const negatives = ["rent", "rental", "to let", "bedsitter", "cheap", "jobs", "airbnb", ...(landLike ? [] : ["land", "plots"])];

  return {
    name: `${p.title} (${area})`.slice(0, 120),
    adGroupName: [beds ? `${beds}-Bed` : "", type, area].filter(Boolean).join(" ").slice(0, 80),
    dailyBudget: 3000,
    ad: { headlines, descriptions, finalUrl: url.toString(), path1: slugPart(area), path2: slugPart(p.status || typePlural) },
    keywords,
    negatives,
  };
}

/**
 * A first draft of a Search ad that promotes an insight (market notes, neighbourhood guides): people searching the
 * question it answers land on the article, then on listings. Same limits as listing ads; staff edit it before anything
 * goes out, and campaigns start paused unless someone with Manage launches them.
 */
export function adDraftFromPost(post: AdPost, brand = SITE_NAME) {
  const url = new URL(`/insights/${post.slug}`, SITE_URL);
  url.searchParams.set("utm_source", "google");
  url.searchParams.set("utm_medium", "cpc");
  url.searchParams.set("utm_campaign", `insight-${post.slug}`.slice(0, 80));
  const topic = (post.category || "Insights").replace(/[^A-Za-z' ]+/g, " ").replace(/\s+/g, " ").trim() || "Insights";
  const words = post.title.replace(/[:?!,.;]/g, "").split(/\s+/).filter(Boolean);
  const short = words.slice(0, 5).join(" ");
  const headlines = unique(
    [
      fit(post.title, 30),
      fit(short, 30),
      fit(`${capital(topic)}: Nairobi`, 30),
      "Nairobi Luxury Property Notes",
      "Read the Full Insight",
      "Kenya Luxury Real Estate",
      fit(brand, 30),
      "Talk to a Pavani Advisor",
      "Luxury Homes in Nairobi",
      "Off-Plan and Ready Homes",
    ].filter((h) => h && h.length <= 30),
  ).slice(0, 15);
  const descriptions = unique(
    [
      clip(post.excerpt || post.title, 90),
      clip(`Market notes and neighbourhood guides for buyers and investors in Nairobi, from ${brand}.`, 90),
      clip("Then browse luxury apartments, villas and off-plan homes across Nairobi's best addresses.", 90),
    ].filter((d) => d.length >= 25 && d.length <= 90),
  ).slice(0, 4);
  const stop = new Set(["the", "a", "an", "to", "of", "in", "before", "you", "your", "and", "for", "what", "how", "on", "is", "why", "with"]);
  const core = words.map((w) => w.toLowerCase()).filter((w) => !stop.has(w)).slice(0, 4).join(" ");
  const keywords = unique([core, `${core} nairobi`, `nairobi luxury property ${topic.toLowerCase()}`, "luxury real estate nairobi"].map(keyword))
    .filter((k) => k.length > 3)
    .map((text) => ({ text, matchType: "PHRASE" as const }));
  return {
    name: `Insight · ${post.title}`.slice(0, 120),
    adGroupName: short.slice(0, 80) || "Insight",
    dailyBudget: 1500,
    ad: { headlines, descriptions, finalUrl: url.toString(), path1: "Insights", path2: slugPart(topic) },
    keywords,
    negatives: ["jobs", "pdf", "rent", "rental", "cheap", "course"],
  };
}
