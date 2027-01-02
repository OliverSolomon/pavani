/* eslint-disable @typescript-eslint/no-explicit-any --
 * The schema.org builders below consume Sanity documents whose shape is
 * defined by GROQ projections rather than by TypeScript. Typing each builder
 * against a generated document type would couple this file to every query and
 * break whenever a projection changes, for no runtime benefit — these
 * functions only ever read optional fields and omit what is missing.
 */
/**
 * Central SEO configuration + JSON-LD (schema.org) builders.
 *
 * Set NEXT_PUBLIC_SITE_URL to the live production domain in Vercel so canonical
 * URLs, Open Graph tags and structured data all point at the right origin.
 */
import type { Metadata } from "next";
import { edgeUrl } from "@/lib/media";

/**
 * The canonical origin for the whole site.
 *
 * This value ends up in every canonical tag, sitemap entry, Open Graph image
 * URL and JSON-LD @id. If it does not match the domain actually being served,
 * search engines treat the real pages as duplicates of a domain that does not
 * exist, and the site can drop out of the index entirely — so the fallback is
 * the live production domain, never a placeholder.
 *
 * Still set NEXT_PUBLIC_SITE_URL in Vercel; the fallback is a safety net.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.pavanirealtyco.com")
  .replace(/\/+$/, "")
  // The bare domain answers with a 308 to www. Canonicals and link previews
  // must name the host that answers directly, or WhatsApp drops the card.
  .replace(/^https:\/\/pavanirealtyco\.com$/, "https://www.pavanirealtyco.com");
export const SITE_NAME = "Pavani Realty Co";

/** Where link previews and share messages point. The same as SITE_URL, kept as its own name for clarity at call sites. */
export const SHARE_ORIGIN = SITE_URL;

export type ShareKind = "page" | "property" | "insight" | "neighborhood";

/**
 * The generated 1200x630 JPEG card for a page, listing, article or neighbourhood (app/og).
 * Cards are cached at the CDN for a day, so pass the document's _updatedAt as
 * `version`: an edit then gives the card a new URL instead of a stale image.
 */
export function shareImage(kind: ShareKind, slug: string, version?: string | null) {
  let clean = slug;
  try {
    clean = decodeURIComponent(slug);
  } catch {
    // Keep the raw value; the check below rejects anything malformed.
  }
  if (!/^[a-z0-9][a-z0-9-]{0,199}$/i.test(clean)) return `${SHARE_ORIGIN}/og/page/home`;
  const stamp = version ? Date.parse(version) : NaN;
  return `${SHARE_ORIGIN}/og/${kind}/${clean}${Number.isFinite(stamp) ? `?v=${stamp.toString(36)}` : ""}`;
}

/** An absolute link to a page on the origin that answers directly, for share messages. */
export function shareUrl(path = "/") {
  return `${SHARE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`.replace(/(.)\/$/, "$1");
}

export const SITE_TAGLINE = "Luxury Real Estate in Kenya";
/**
 * Default social share image. Kept at exactly 1200x630 and as a compressed JPEG
 * (well under 300 KB) because WhatsApp silently drops link previews whose image
 * is over roughly 500 KB, and the declared og:image:width/height must match the
 * real file or some scrapers reject it.
 */
export const OG_IMAGE = `${SHARE_ORIGIN}/og-image.jpg`;
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_ALT = "Pavani Realty Co, luxury real estate in Kenya";
export const TWITTER_HANDLE = "@pavanirealty";

/** Brand crimson, used for the mobile browser toolbar and the web app manifest. */
export const THEME_COLOR = "#82000d";
export const BACKGROUND_COLOR = "#faf8f4";

/** Kept under ~155 characters so Google does not truncate it in results. */
export const DEFAULT_DESCRIPTION =
  "Pavani Realty Co is Kenya's luxury real estate authority: exclusive apartments, villas and off-plan homes across Nairobi's most prestigious neighbourhoods.";

/**
 * Makes any share image safe for WhatsApp, Facebook, LinkedIn and X.
 *
 * Images uploaded in Sanity are served at their original size (often several
 * megabytes), which is too heavy for WhatsApp previews. Sanity's image CDN can
 * resize on the fly, so those URLs are rewritten to a 1200x630 JPEG crop.
 * External URLs are passed through untouched; with no URL the default is used.
 */
export function ogImageUrl(url?: string | null): string {
  if (!url) return OG_IMAGE;
  const sanityImage = url.includes("cdn.sanity.io/images/") || url.includes("/s/images/");
  if (!sanityImage) return url;
  try {
    const u = new URL(edgeUrl(url));
    u.searchParams.set("w", String(OG_IMAGE_WIDTH));
    u.searchParams.set("h", String(OG_IMAGE_HEIGHT));
    u.searchParams.set("fit", "crop");
    u.searchParams.set("fm", "jpg");
    u.searchParams.set("q", "80");
    return u.toString();
  } catch {
    return url;
  }
}

/** Primary keyword cluster targeting "luxury properties in Kenya" and its variants. */
export const DEFAULT_KEYWORDS = [
  "luxury properties in Kenya",
  "luxury real estate Kenya",
  "luxury homes for sale in Kenya",
  "luxury apartments Nairobi",
  "luxury villas Nairobi",
  "property for sale in Nairobi",
  "off-plan properties Nairobi",
  "high-end real estate Nairobi",
  "premium properties Kenya",
  "Westlands apartments for sale",
  "Kilimani apartments for sale",
  "Karen homes for sale",
  "Pavani Realty",
];

export function absoluteUrl(path = ""): string {
  if (!path) return SITE_URL;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * The absolute URL of a page with every path segment percent-encoded exactly once. The sitemap, IndexNow and the
 * crawl check all name pages this way, so a slug with an accent or a space is the same URL everywhere.
 */
export function pageUrl(path: string): string {
  const encoded = path
    .split("/")
    .map((part) => {
      if (!part) return part;
      try {
        return encodeURIComponent(decodeURIComponent(part));
      } catch {
        return encodeURIComponent(part);
      }
    })
    .join("/");
  return `${SITE_URL}${encoded}`;
}

/** Where each CMS document type is published. Types not listed here have no page of their own. */
const DOCUMENT_PATHS: Record<string, string> = {
  property: "/properties",
  post: "/insights",
  district: "/neighborhoods",
};

/** The public URL of a listing, article or neighbourhood, or null for a document that has no page. */
export function documentUrl(type: string | undefined, slug: string | undefined | null): string | null {
  const base = type ? DOCUMENT_PATHS[type] : undefined;
  return base && slug ? pageUrl(`${base}/${slug}`) : null;
}

/* ─────────────────────────────── Structured data ─────────────────────────────── */

const ORG_ID = `${SITE_URL}/#organization`;
const WEBSITE_ID = `${SITE_URL}/#website`;

/** The neighbourhoods the agency works in, for areaServed. */
const AREAS_SERVED = [
  "Westlands",
  "Kilimani",
  "Karen",
  "Muthaiga",
  "Runda",
  "Lavington",
  "Riverside",
  "Gigiri",
  "Parklands",
  "Spring Valley",
  "Kileleshwa",
  "Brookside",
];

/** Sanity stores "KSh"; schema.org and Google want the ISO 4217 code, so "KSH" would be read as no currency at all. */
function currencyCode(currency?: string | null): string {
  const code = (currency || "KES").trim().toUpperCase();
  return code === "KSH" || code === "KSHS" ? "KES" : code;
}

/** Off-plan and under-construction homes are sold before they are built; only ready homes are in stock. */
function availability(status?: string | null): string {
  const value = status?.trim().toLowerCase();
  return !value || value === "ready" ? "https://schema.org/InStock" : "https://schema.org/PreSale";
}

/**
 * RealEstateAgent (a LocalBusiness subtype) — powers local + brand SERP presence.
 *
 * This is what ties the brand to a place. Queries like "luxury property agents in Nairobi" or "premium real estate
 * Westlands" are local-intent queries, and without a LocalBusiness node with an address and service area the site is
 * not a candidate for them at all. It is the one agency node on the site, so search engines and assistants see a
 * single entity with its logo, contacts, profiles and service area together.
 */
export function organizationSchema(settings?: any) {
  const contact = settings?.contact || {};
  const socials = settings?.socials || {};
  const brand = settings?.brand || {};
  const sameAs = [
    socials.linkedin, socials.facebook, socials.instagram,
    socials.youtube, socials.tiktok, socials.twitter,
  ].filter(Boolean);
  const hours = openingHoursSpec(contact.openingHours);
  const geo = officeGeo(contact);

  return {
    "@type": "RealEstateAgent",
    "@id": ORG_ID,
    name: SITE_NAME,
    alternateName: "Pavani Realty",
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: brand.logoPrimary || `${SITE_URL}/logo-crimson.svg` },
    image: OG_IMAGE,
    description: DEFAULT_DESCRIPTION,
    ...(contact.phone ? { telephone: contact.phone } : {}),
    ...(contact.email ? { email: contact.email } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: contact.address || "Westlands",
      addressLocality: "Nairobi",
      addressRegion: "Nairobi",
      addressCountry: "KE",
    },
    areaServed: [
      { "@type": "City", name: "Nairobi" },
      { "@type": "Country", name: "Kenya" },
      ...AREAS_SERVED.map((name) => ({ "@type": "Place", name: `${name}, Nairobi` })),
    ],
    priceRange: "$$$$",
    currenciesAccepted: "KES, USD",
    knowsAbout: [
      "Luxury Real Estate",
      "Property Investment",
      "Off-Plan Developments",
      "Prime Residential Property",
      ...DEFAULT_KEYWORDS,
    ],
    ...(sameAs.length ? { sameAs } : {}),
    ...(hours.length ? { openingHours: hours } : {}),
    ...(geo ? { geo } : {}),
  };
}

const DAY_CODE = "(Mo|Tu|We|Th|Fr|Sa|Su)";
const HOURS_ENTRY = new RegExp(`^${DAY_CODE}(-${DAY_CODE})?( ${DAY_CODE}(-${DAY_CODE})?)* \\d{2}:\\d{2}-\\d{2}:\\d{2}$`);

/** "Mo-Fr 08:30-17:30, Sa 09:00-13:00" (Studio → Contact Details) as schema.org openingHours entries; others are dropped. */
export function openingHoursSpec(value: unknown): string[] {
  return String(value ?? "")
    .split(/[;,\n]/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter((part) => HOURS_ENTRY.test(part));
}

/** The office's map position from Contact Details, when both numbers are set and plausible. */
export function officeGeo(contact: { officeLatitude?: unknown; officeLongitude?: unknown } | null | undefined) {
  const latitude = Number(contact?.officeLatitude);
  const longitude = Number(contact?.officeLongitude);
  if (!contact?.officeLatitude || !contact?.officeLongitude || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { "@type": "GeoCoordinates", latitude, longitude };
}

export function websiteSchema() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: SITE_URL,
    name: SITE_NAME,
    inLanguage: "en-KE",
    publisher: { "@id": ORG_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/properties?search={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: absoluteUrl(it.path),
    })),
  };
}

/** Property listing → Product + Offer so the price is eligible for rich results. */
export function propertyListingSchema(property: any) {
  const url = absoluteUrl(`/properties/${property.slug}`);
  const amount = typeof property.price === "object" ? property.price?.amount : property.price;
  const currency = typeof property.price === "object" ? property.price?.currency : undefined;
  const districtName = typeof property.district === "object" ? property.district?.name : property.district;
  const beds = property.details?.split("|")[0]?.trim();
  const baths = property.details?.split("|")[1]?.trim();
  const images = [
    property.imageUrl,
    ...(property.media?.map((m: any) => m.url).filter(Boolean) || []),
  ].filter(Boolean).slice(0, 6);

  const additionalProperty = [
    beds && { "@type": "PropertyValue", name: "Bedrooms", value: beds },
    baths && { "@type": "PropertyValue", name: "Bathrooms", value: baths },
    property.size && { "@type": "PropertyValue", name: "Floor size", value: property.size },
    property.yearBuilt && { "@type": "PropertyValue", name: "Year built", value: property.yearBuilt },
    property.status && { "@type": "PropertyValue", name: "Status", value: property.status },
  ].filter(Boolean);

  return {
    "@type": "Product",
    name: property.title,
    description: property.shortDescription || `${property.title} — luxury property for sale in ${districtName || "Nairobi"}, Kenya.`,
    ...(images.length ? { image: images } : {}),
    url,
    sku: property._id,
    category: "Luxury Residential Property",
    brand: { "@type": "Organization", "@id": ORG_ID, name: SITE_NAME, url: SITE_URL },
    ...(additionalProperty.length ? { additionalProperty } : {}),
    ...(amount
      ? {
          offers: {
            "@type": "Offer",
            price: String(amount).replace(/[^0-9.]/g, "") || undefined,
            priceCurrency: currencyCode(currency),
            availability: availability(property.status),
            url,
            seller: { "@id": ORG_ID },
          },
        }
      : {}),
  };
}

/**
 * RealEstateListing — the type search engines and AI assistants actually
 * associate with property. Emitted alongside the Product node above: Product
 * carries the price into shopping/rich results, RealEstateListing carries the
 * meaning ("this is a home for sale in Kilimani, Nairobi, Kenya").
 *
 * The address block is the part that wins location queries. Without an explicit
 * addressLocality / addressRegion / addressCountry, a page about a Karen villa
 * is just a page with the word "Karen" on it.
 */
export function realEstateListingSchema(property: any) {
  const url = absoluteUrl(`/properties/${property.slug}`);
  const districtName =
    typeof property.district === "object" ? property.district?.name : property.district;
  const amount = typeof property.price === "object" ? property.price?.amount : property.price;
  const currency = typeof property.price === "object" ? property.price?.currency : undefined;
  const beds = property.details?.split("|")[0]?.trim();
  const baths = property.details?.split("|")[1]?.trim();
  const images = [
    property.imageUrl,
    ...(property.media?.map((m: any) => m.url).filter(Boolean) || []),
  ].filter(Boolean).slice(0, 6);

  // Coordinates come from the pasted Google Maps link where one exists.
  const coords = extractLatLng(property.googleMapsUrl);

  const amenityFeature = [
    ...(property.amenities ?? []),
    ...(property.otherAmenities ?? []),
  ]
    .slice(0, 30)
    .map((value: string) => ({
      "@type": "LocationFeatureSpecification",
      name: amenityDisplayName(value),
      value: true,
    }));

  return {
    "@type": "RealEstateListing",
    name: property.title,
    url,
    description:
      property.shortDescription ||
      `${property.title} — luxury property for sale in ${districtName || "Nairobi"}, Kenya.`,
    ...(images.length ? { image: images } : {}),
    datePosted: property._createdAt || undefined,
    ...(amount
      ? {
          offers: {
            "@type": "Offer",
            price: String(amount).replace(/[^0-9.]/g, "") || undefined,
            priceCurrency: currencyCode(currency),
            availability: availability(property.status),
            url,
            seller: { "@id": ORG_ID },
          },
        }
      : {}),
    about: {
      "@type": "SingleFamilyResidence",
      name: property.title,
      ...(beds ? { numberOfBedrooms: parseInt(beds, 10) || undefined } : {}),
      ...(baths ? { numberOfBathroomsTotal: parseInt(baths, 10) || undefined } : {}),
      ...(property.size ? { floorSize: { "@type": "QuantitativeValue", name: property.size } } : {}),
      address: {
        "@type": "PostalAddress",
        ...(property.street ? { streetAddress: property.street } : {}),
        addressLocality: districtName || "Nairobi",
        addressRegion: property.county || "Nairobi County",
        addressCountry: "KE",
      },
      ...(coords
        ? { geo: { "@type": "GeoCoordinates", latitude: coords.lat, longitude: coords.lng } }
        : {}),
      ...(amenityFeature.length ? { amenityFeature } : {}),
    },
  };
}

/** Pulls @lat,lng out of a pasted Google Maps URL, if present. */
function extractLatLng(mapsUrl?: string): { lat: number; lng: number } | null {
  if (!mapsUrl) return null;
  const at = mapsUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: parseFloat(at[1]), lng: parseFloat(at[2]) };
  const q = mapsUrl.match(/[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (q) return { lat: parseFloat(q[1]), lng: parseFloat(q[2]) };
  return null;
}

/** Amenity slug → readable name, kept local to avoid a schema-layer import cycle. */
function amenityDisplayName(value: string): string {
  return value
    .replace(/^(security|utility|access|leisure|community|interior|outdoor|service)-/, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** VideoObject for a property's YouTube tour → eligible for video rich results. */
export function videoSchema(property: any, youTubeId: string) {
  return {
    "@type": "VideoObject",
    name: `${property.title} — Video Tour`,
    description: property.shortDescription || `Video tour of ${property.title}.`,
    thumbnailUrl: [`https://i.ytimg.com/vi/${youTubeId}/maxresdefault.jpg`],
    uploadDate: property._createdAt || new Date().toISOString(),
    contentUrl: `https://www.youtube.com/watch?v=${youTubeId}`,
    embedUrl: `https://www.youtube.com/embed/${youTubeId}`,
  };
}

/**
 * BlogPosting for an insight article.
 *
 * Beyond basic indexing this is tuned for answer engines. Three things move the
 * needle on being cited by ChatGPT, Perplexity and AI Overviews:
 *  · `abstract` / `description` carrying the TL;DR — roughly 44% of LLM
 *    citations come from the opening portion of a page, so the summary is the
 *    passage most likely to be quoted
 *  · `citation` listing the sources the piece draws on, which is a direct
 *    verifiability signal
 *  · `speakable` marking which parts are safe to read aloud or extract
 *
 * @param opts.citations sources collected from inline citation marks
 * @param opts.wordCount computed from the body
 */
export function articleSchema(
  post: any,
  opts?: { citations?: { title: string; url?: string; publisher?: string }[]; wordCount?: number }
) {
  const url = absoluteUrl(`/insights/${post.slug}`);
  const takeaways = (post.keyTakeaways ?? []).filter(Boolean);
  const citations = (opts?.citations ?? []).filter((c) => c?.title);

  return {
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: post.title,
    description: post.tldr || post.excerpt || post.title,
    ...(post.tldr ? { abstract: post.tldr } : {}),
    ...(post.coverImage ? { image: [post.coverImage] } : {}),
    datePublished: post.publishedAt,
    dateModified: post._updatedAt || post.publishedAt,
    author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    publisher: { "@id": ORG_ID },
    mainEntityOfPage: url,
    url,
    inLanguage: "en-KE",
    isAccessibleForFree: true,
    ...(post.category ? { articleSection: post.category } : {}),
    ...(opts?.wordCount ? { wordCount: opts.wordCount } : {}),
    ...(takeaways.length ? { keywords: takeaways.join(", ") } : {}),
    ...(citations.length
      ? {
          citation: citations.map((c) => ({
            "@type": "CreativeWork",
            name: c.title,
            ...(c.url ? { url: c.url } : {}),
            ...(c.publisher ? { publisher: { "@type": "Organization", name: c.publisher } } : {}),
          })),
        }
      : {}),
    // Tells assistants which parts of the page are the summary.
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: [".summary-tldr-text", ".summary-takeaway-list", ".article-standfirst"],
    },
  };
}

export function itemListSchema(properties: any[]) {
  return {
    "@type": "ItemList",
    itemListElement: (properties || []).slice(0, 25).map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(`/properties/${p.slug}`),
      name: p.title,
    })),
  };
}

export function faqPageSchema(items: { q: string; a: string }[]) {
  return {
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.q,
      acceptedAnswer: { "@type": "Answer", text: it.a },
    })),
  };
}

/** Visible + structured FAQ for the properties page (long-tail "luxury properties in Kenya" intent). */
export const PROPERTY_FAQS = [
  {
    q: "Where can I buy luxury properties in Kenya?",
    a: "Kenya's luxury property market is concentrated in Nairobi's prime neighbourhoods — Westlands, Kilimani, Karen, Muthaiga, Runda and Riverside. Pavani Realty Co curates exclusive apartments, villas and off-plan developments across these prestigious addresses.",
  },
  {
    q: "How much do luxury homes cost in Nairobi?",
    a: "Luxury apartments in Nairobi typically start from around KES 15 million, while premium villas and standalone homes in gated estates such as Karen and Runda can range from KES 60 million upwards, depending on size, finish and location.",
  },
  {
    q: "Can foreigners buy property in Kenya?",
    a: "Yes. Foreign nationals can own apartments and leasehold property in Kenya. Pavani Realty Co guides international buyers through due diligence, legal documentation and the full acquisition process.",
  },
  {
    q: "What are off-plan properties?",
    a: "Off-plan properties are homes bought before or during construction, usually at a lower entry price with flexible payment plans. They are one of the strongest routes to capital growth in Nairobi's luxury market.",
  },
];

/** Wraps schema.org nodes in a single @graph document. */
export function graph(...nodes: object[]) {
  return {
    "@context": "https://schema.org",
    "@graph": nodes,
  };
}

/* ─────────────────────────── CMS-aware page metadata ─────────────────────────── */

interface SeoInput {
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  ogImage?: string;
  noIndex?: boolean;
}

/**
 * Builds a Next.js Metadata object, preferring editor-supplied Sanity `seo`
 * fields and falling back to the code-computed title/description/image.
 * When `metaTitle` is set the brand suffix is NOT appended (editor has full control).
 */
export function resolveMeta(opts: {
  seo?: SeoInput | null;
  title: string;
  description: string;
  path: string;
  /** The generated share card for this page. Preferred over `image`: it is small, branded and cached. */
  card?: { kind: ShareKind; slug: string; version?: string | null };
  image?: string;
  type?: "website" | "article";
  publishedTime?: string;
}): Metadata {
  const { seo, title, description, path, card, image, type = "website", publishedTime } = opts;
  const finalTitle = seo?.metaTitle || title;
  const finalDesc = seo?.metaDescription || description;
  const ogImg = seo?.ogImage
    ? ogImageUrl(seo.ogImage)
    : card
      ? shareImage(card.kind, card.slug, card.version)
      : ogImageUrl(image);
  // Sanity images are cropped to 1200x630 and generated cards are made at that size; any other URL is unknown.
  const knownSize = ogImg.startsWith(SHARE_ORIGIN) || ogImg !== (seo?.ogImage || image);

  const og: Record<string, unknown> = {
    title: seo?.metaTitle ? finalTitle : `${finalTitle} | ${SITE_NAME}`,
    description: finalDesc,
    url: shareUrl(path),
    siteName: SITE_NAME,
    locale: "en_KE",
    type,
    images: [
      {
        url: ogImg,
        alt: finalTitle,
        ...(knownSize
          ? { width: OG_IMAGE_WIDTH, height: OG_IMAGE_HEIGHT, type: "image/jpeg" }
          : {}),
      },
    ],
  };
  if (publishedTime) og.publishedTime = publishedTime;

  const meta: Metadata = {
    title: seo?.metaTitle ? { absolute: seo.metaTitle } : title,
    description: finalDesc,
    alternates: { canonical: path },
    openGraph: og as Metadata["openGraph"],
    twitter: { card: "summary_large_image", title: finalTitle, description: finalDesc, images: [ogImg] },
  };
  if (seo?.keywords?.length) meta.keywords = seo.keywords;
  if (seo?.noIndex) meta.robots = { index: false, follow: true };
  return meta;
}
