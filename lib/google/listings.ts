import "server-only";
import { client } from "@/sanity/lib/client";

/**
 * Published listings as the Search and Google Ads pages need them, read straight from Sanity (not the CDN, so a listing
 * published a minute ago is already here). Pavani listings are for sale: the project status (Off-Plan, On-Going,
 * Ready) says where the build is, the district and county make the location, and the price may be left empty when it
 * is on request.
 */
export interface AdListing {
  /** The Sanity document id. */
  id: string;
  slug: string;
  title: string;
  buildingName: string | null;
  /** "Off-Plan", "On-Going" or "Ready", as set in Studio. */
  status: string | null;
  district: string | null;
  county: string | null;
  /** The card's specs, for example "3 BR | 4 BA". */
  details: string | null;
  size: string | null;
  propertyTypes: string[];
  /** Null when the price is on request. */
  priceAmount: number | null;
  currency: string;
  summary: string | null;
  updatedAt: string | null;
}

interface Row {
  _id: string;
  slug: string;
  title: string | null;
  buildingName: string | null;
  status: string | null;
  district: string | null;
  county: string | null;
  details: string | null;
  size: string | null;
  propertyType: string[] | null;
  price: { amount?: string | null; currency?: string | null } | string | null;
  shortDescription: string | null;
  _updatedAt: string | null;
}

const FIELDS = `_id, "slug": slug.current, title, buildingName, status, "district": district->name, "county": county->name,
  details, size, propertyType, price, shortDescription, _updatedAt`;

const fresh = () => client.withConfig({ useCdn: false });

/** "520,000,000" → 520000000; anything without a positive number (blank, "TBA", "On request") → null. */
function amount(price: Row["price"]) {
  const raw = typeof price === "object" ? price?.amount : price;
  const digits = String(raw ?? "").replace(/[^0-9.]/g, "");
  const value = Number(digits);
  return digits && Number.isFinite(value) && value > 0 ? value : null;
}

function toListing(row: Row): AdListing {
  const clean = (value: string | null | undefined) => value?.replace(/\s+/g, " ").trim() || null;
  return {
    id: row._id,
    slug: row.slug,
    title: clean(row.title) ?? row.slug,
    buildingName: clean(row.buildingName),
    status: clean(row.status),
    district: clean(row.district),
    county: clean(row.county),
    details: clean(row.details),
    size: clean(row.size),
    propertyTypes: (row.propertyType ?? []).filter(Boolean),
    priceAmount: amount(row.price),
    currency: (typeof row.price === "object" && row.price?.currency) || "KSh",
    summary: clean(row.shortDescription),
    updatedAt: row._updatedAt,
  };
}

/** Every published listing, most recently edited first. */
export async function adListings(): Promise<AdListing[]> {
  const rows = await fresh().fetch<Row[]>(`*[_type == "property" && defined(slug.current) && !(_id in path("drafts.**"))] | order(_updatedAt desc) { ${FIELDS} }`);
  return rows.map(toListing);
}

export async function adListing(slug: string): Promise<AdListing | null> {
  if (!slug) return null;
  const row = await fresh().fetch<Row | null>(`*[_type == "property" && slug.current == $slug && !(_id in path("drafts.**"))][0] { ${FIELDS} }`, { slug });
  return row ? toListing(row) : null;
}

/** "Westlands, Nairobi": the district and county, without repeating one that names both. */
export function listingArea(listing: Pick<AdListing, "district" | "county">) {
  const county = listing.county?.replace(/\s+county$/i, "") || null;
  const parts = [listing.district, county].filter((part): part is string => Boolean(part));
  return [...new Map(parts.map((part) => [part.toLowerCase(), part])).values()].join(", ") || "Nairobi";
}

export interface AdPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  category: string | null;
}

/** Published insights with a page on this site, for "Promote with Google Ads". */
export async function adPosts(): Promise<AdPost[]> {
  return fresh().fetch<AdPost[]>(
    `*[_type == "post" && defined(slug.current) && !(_id in path("drafts.**"))] | order(coalesce(publishedAt, _updatedAt) desc)[0...200]{ "id": _id, "slug": slug.current, "title": coalesce(title, slug.current), excerpt, category }`
  );
}

export async function adPost(slug: string): Promise<AdPost | null> {
  if (!slug) return null;
  return fresh().fetch<AdPost | null>(
    `*[_type == "post" && slug.current == $slug && !(_id in path("drafts.**"))][0]{ "id": _id, "slug": slug.current, "title": coalesce(title, slug.current), excerpt, category }`,
    { slug }
  );
}
