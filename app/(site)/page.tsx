import { HOME_PAGE_QUERY, SITE_SETTINGS_QUERY, TESTIMONIALS_QUERY } from "@/sanity/lib/queries";
import { sanityFetch } from "@/sanity/lib/live";
import HomeClient from "./HomeClient";
import JsonLd from "@/components/JsonLd";
import { graph, itemListSchema, resolveMeta } from "@/lib/seo";

export async function generateMetadata() {
  // The home card is the crimson wordmark (public/og-image.jpg) unless Studio → Settings → General sets one.
  let ogImage: string | undefined;
  try {
    const { data } = await sanityFetch({ query: SITE_SETTINGS_QUERY });
    ogImage = data?.general?.ogImage ?? undefined;
  } catch {}
  return resolveMeta({
    seo: { metaTitle: "Luxury Properties in Kenya | Pavani Realty Co", ogImage },
    title: "Luxury Properties in Kenya",
    description:
      "Luxury apartments, villas and off-plan homes for sale in Nairobi's most prestigious neighbourhoods. Kenya's finest real estate, by Pavani Realty Co.",
    path: "/",
  });
}

export default async function Home() {
  try {
    const [{ data: homeData }, { data: siteSettings }, { data: testimonials }] = await Promise.all([
      sanityFetch({ query: HOME_PAGE_QUERY }),
      sanityFetch({ query: SITE_SETTINGS_QUERY }),
      sanityFetch({ query: TESTIMONIALS_QUERY }),
    ]);
    const featured = homeData?.propertiesSection?.featuredProperties ?? [];
    return (
      <>
        {featured.length > 0 && <JsonLd data={graph(itemListSchema(featured))} />}
        <HomeClient data={homeData ?? {}} settings={siteSettings} testimonials={testimonials ?? []} />
      </>
    );
  } catch (err) {
    console.error("[Home] Sanity fetch failed:", err);
    return <HomeClient data={{}} settings={undefined} testimonials={[]} />;
  }
}
