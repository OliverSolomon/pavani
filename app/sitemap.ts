import type { MetadataRoute } from "next";
import { client } from "@/sanity/lib/client";
import { SITE_URL, pageUrl } from "@/lib/seo";
import { PRIVACY_POLICY, TERMS_OF_USE } from "@/lib/legal";

/* Pulls live content from Sanity so every property, article and neighbourhood is
   discoverable. Property entries carry an image for Google Image indexing. */
const SITEMAP_QUERY = `{
  "properties": *[_type == "property" && defined(slug.current)]{
    "slug": slug.current,
    _updatedAt,
    "image": coalesce(image.asset->url, image.externalUrl, media[_type=="image"][0].asset->url, media[_type=="externalImage"][0].url)
  },
  "posts": *[_type == "post" && defined(slug.current)]{ "slug": slug.current, _updatedAt },
  "districts": *[_type == "district" && defined(slug.current)]{ "slug": slug.current, _updatedAt },
  "pages": *[_type in $pageTypes && !(_id in path("drafts.**"))]{ "slug": _type, _updatedAt }
}`;

/** The Studio documents that feed the fixed pages, so each page's <lastmod> is when its own content last changed. */
const PAGE_TYPES = ["heroSection", "propertiesSection", "aboutPage", "contactPage", "insightsPage", "generalSettings", "contactSettings"];

interface Entry {
  slug: string;
  _updatedAt?: string;
  image?: string;
}

/**
 * Next writes sitemap URLs into the XML without escaping them. A bare "&" (for example in an Unsplash image URL's query
 * string) makes the whole file invalid, and Google then reads none of it: Search Console showed "Parsing error" and 0
 * discovered pages. Escape every URL here.
 */
const xmlSafe = (url: string) => url.replace(/&(?!amp;|lt;|gt;|quot;|apos;)/g, "&amp;");

const date = (value?: string) => {
  const parsed = value ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : undefined;
};

/** The newest edit among these documents: a real content date for the pages that list them. */
const newest = (entries: Entry[]) =>
  entries.reduce<Date | undefined>((latest, entry) => {
    const at = date(entry._updatedAt);
    return at && (!latest || at > latest) ? at : latest;
  }, undefined);

/**
 * lastModified is only ever a real content date. Stamping pages with the time of the request made every URL look
 * changed on every fetch, and Google learns to ignore a sitemap's lastmod when it does that, which is the signal that
 * gets a new listing crawled quickly. Fixed pages take the edit time of the Studio documents that feed them; every URL
 * carries a date, so the IndexNow 48-hour catch-up re-sends hub pages when what they list changes.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let data: { properties?: Entry[]; posts?: Entry[]; districts?: Entry[]; pages?: Entry[] } = {};
  try {
    data = await client.fetch(SITEMAP_QUERY, { pageTypes: PAGE_TYPES });
  } catch (err) {
    console.error("[sitemap] Sanity fetch failed:", err);
  }

  const listingsChanged = newest(data.properties || []);
  const postsChanged = newest(data.posts || []);
  const page = (...types: string[]) => (data.pages || []).filter((entry) => types.includes(entry.slug));
  // Only for a page whose documents were never saved (it still shows the built-in copy): the newest known edit.
  const fallback = newest([...(data.pages || []), ...(data.properties || []), ...(data.posts || []), ...(data.districts || [])]);
  const when = (at?: Date) => (at ?? fallback ? { lastModified: (at ?? fallback)! } : {});
  const latest = (...dates: (Date | undefined)[]) => dates.reduce<Date | undefined>((a, b) => (b && (!a || b > a) ? b : a), undefined);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, ...when(latest(listingsChanged, postsChanged, newest(page("heroSection", "propertiesSection", "generalSettings")))), changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/properties`, ...when(listingsChanged), changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/insights`, ...when(latest(postsChanged, newest(page("insightsPage")))), changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE_URL}/neighborhoods`, ...when(newest(data.districts || [])), changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/about`, ...when(newest(page("aboutPage"))), changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/contact`, ...when(newest(page("contactPage", "contactSettings"))), changeFrequency: "monthly", priority: 0.6 },
    // The gallery shows the featured listings' photos.
    { url: `${SITE_URL}/gallery`, ...when(latest(newest(page("propertiesSection")), listingsChanged)), changeFrequency: "monthly", priority: 0.5 },
    // The legal pages' copy is in lib/legal.ts; their lastmod is the "last updated" date shown on the page.
    { url: `${SITE_URL}/privacy`, lastModified: new Date(`${PRIVACY_POLICY.updated}T00:00:00Z`), changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE_URL}/terms`, lastModified: new Date(`${TERMS_OF_USE.updated}T00:00:00Z`), changeFrequency: "yearly", priority: 0.2 },
  ];

  const statusRoutes: MetadataRoute.Sitemap = ["off-plan", "on-going", "ready"].map((s) => ({
    url: `${SITE_URL}/properties/${s}`,
    ...when(listingsChanged),
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const properties: MetadataRoute.Sitemap = (data.properties || []).map((p) => ({
    url: xmlSafe(pageUrl(`/properties/${p.slug}`)),
    ...when(date(p._updatedAt)),
    changeFrequency: "weekly",
    priority: 0.8,
    ...(p.image ? { images: [xmlSafe(p.image)] } : {}),
  }));

  const posts: MetadataRoute.Sitemap = (data.posts || []).map((p) => ({
    url: xmlSafe(pageUrl(`/insights/${p.slug}`)),
    ...when(date(p._updatedAt)),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const districts: MetadataRoute.Sitemap = (data.districts || []).map((d) => ({
    url: xmlSafe(pageUrl(`/neighborhoods/${d.slug}`)),
    ...when(date(d._updatedAt)),
    changeFrequency: "monthly",
    priority: 0.5,
  }));

  return [...staticRoutes, ...statusRoutes, ...properties, ...posts, ...districts];
}
