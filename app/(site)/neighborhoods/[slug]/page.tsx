import { NEIGHBORHOOD_QUERY, SITE_SETTINGS_QUERY } from "@/sanity/lib/queries";
import { sanityFetch } from "@/sanity/lib/live";
import NeighborhoodClient from "./NeighborhoodClient";
import { notFound } from "next/navigation";
import { DISTRICT_BY_SLUG } from "@/lib/neighborhoods";
import { absoluteUrl, breadcrumbSchema, graph, resolveMeta } from "@/lib/seo";
import JsonLd from "@/components/JsonLd";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = DISTRICT_BY_SLUG[slug];
  try {
    const { data: neighborhood } = await sanityFetch({ query: NEIGHBORHOOD_QUERY, params: { slug } });
    const name = neighborhood?.name || guide?.name;
    if (!name) return { title: "Neighbourhood Not Found" };
    return resolveMeta({
      title: `${name} — Luxury Property & Neighbourhood Guide`,
      description: guide?.summary || `Explore luxury homes and living in ${name}, Nairobi, with Pavani Realty Co's neighbourhood guide.`,
      path: `/neighborhoods/${slug}`,
      card: { kind: "neighborhood", slug, version: neighborhood?._updatedAt },
    });
  } catch {
    return { title: guide ? `${guide.name} — Neighbourhood Guide` : "Neighbourhood Guide" };
  }
}

export default async function NeighborhoodPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = DISTRICT_BY_SLUG[slug] ?? null;

  let neighborhood: any = null;
  let siteSettings: any = undefined;
  try {
    const [{ data: n }, { data: s }] = await Promise.all([
      sanityFetch({ query: NEIGHBORHOOD_QUERY, params: { slug } }),
      sanityFetch({ query: SITE_SETTINGS_QUERY }),
    ]);
    neighborhood = n;
    siteSettings = s;
  } catch (err) {
    console.error("[NeighborhoodPage] Sanity fetch failed:", err);
  }

  // Fall back to the local registry so guide pages always render.
  if (!neighborhood && !guide) notFound();

  // The neighbourhood as a Place, with its centre from the local guide, so search engines and AI assistants can tie
  // the guide to the map.
  const name = neighborhood?.name || guide?.name;
  const url = absoluteUrl(`/neighborhoods/${slug}`);
  const place = {
    "@type": "Place",
    "@id": `${url}#place`,
    name: `${name}, Nairobi`,
    url,
    ...(guide?.summary || neighborhood?.description ? { description: guide?.summary || neighborhood?.description } : {}),
    ...(neighborhood?.mainImage ? { image: neighborhood.mainImage } : {}),
    address: { "@type": "PostalAddress", addressLocality: name, addressRegion: neighborhood?.county || "Nairobi", addressCountry: "KE" },
    containedInPlace: { "@type": "City", name: "Nairobi", address: { "@type": "PostalAddress", addressCountry: "KE" } },
    ...(guide?.center ? { geo: { "@type": "GeoCoordinates", latitude: guide.center.lat, longitude: guide.center.lng } } : {}),
  };
  const jsonLd = graph(
    breadcrumbSchema([
      { name: "Home", path: "/" },
      { name: "Neighbourhoods", path: "/neighborhoods" },
      { name: String(name), path: `/neighborhoods/${slug}` },
    ]),
    place,
  );

  return (
    <>
      <JsonLd data={jsonLd} />
      <NeighborhoodClient neighborhood={neighborhood} guide={guide} settings={siteSettings} />
    </>
  );
}
